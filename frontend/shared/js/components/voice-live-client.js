/**
 * Direct Native Audio-to-Audio Gemini Live WebSocket client (`BidiGenerateContentConstrained`).
 *
 * Audio specifications:
 * - Microphone input: 16 kHz, mono, 16-bit signed PCM little-endian (`audio/pcm;rate=16000`)
 * - Model audio output: 24 kHz, mono, 16-bit signed PCM little-endian
 * - Independent microphone stream vs speaker GainNode mute
 * - Barge-in / interruption clears queued playback immediately
 * - Session resumption handle + bounded reconnects + complete media cleanup
 *
 * Uses NO SpeechRecognition, NO speechSynthesis, and NO permanent API key in the browser.
 */

import { apiRequest } from "../services/api-client.js";

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const MAX_RECONNECT_ATTEMPTS = 2;

const WORKLET_PROCESSOR_CODE = `
class KcPcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.targetRate = (options && options.processorOptions && options.processorOptions.targetSampleRate) || 16000;
    this.inRate = sampleRate || 48000;
    this.residual = [];
  }
  process(inputs) {
    const input = inputs && inputs[0] && inputs[0][0];
    if (!input || input.length === 0) return true;
    const ratio = this.inRate / this.targetRate;
    const buf = this.residual.length > 0 ? new Float32Array(this.residual.length + input.length) : input;
    if (this.residual.length > 0) {
      buf.set(this.residual, 0);
      buf.set(input, this.residual.length);
    }
    const outLength = Math.floor(buf.length / ratio);
    if (outLength <= 0) {
      this.residual = Array.from(buf);
      return true;
    }
    const pcm16 = new Int16Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const idx = Math.floor(i * ratio);
      const s = Math.max(-1, Math.min(1, buf[idx]));
      pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const consumed = Math.floor(outLength * ratio);
    this.residual = Array.from(buf.slice(consumed));
    this.port.postMessage(pcm16.buffer, [pcm16.buffer]);
    return true;
  }
}
registerProcessor('kc-pcm16-capture', KcPcm16CaptureProcessor);
`;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function downsampleToInt16(floatSamples, inputRate, targetRate) {
  if (inputRate === targetRate) {
    const out = new Int16Array(floatSamples.length);
    for (let i = 0; i < floatSamples.length; i++) {
      const s = Math.max(-1, Math.min(1, floatSamples[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / targetRate;
  const outLength = Math.floor(floatSamples.length / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const idx = Math.floor(i * ratio);
    const s = Math.max(-1, Math.min(1, floatSamples[idx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export class GeminiLiveVoiceClient {
  constructor({ portalRole, language, onStateChange, onCaption, onError, onToolCall }) {
    this.portalRole = portalRole;
    this.language = language || "en";
    this.onStateChange = onStateChange || (() => {});
    this.onCaption = onCaption || (() => {});
    this.onError = onError || (() => {});
    this.onToolCall = onToolCall || (async () => ({ ok: false }));

    this.ws = null;
    this.connectionState = "disconnected"; // disconnected | connecting | connected | reconnecting | error
    this.micActive = false;
    this.speakerMuted = false;
    this.isProcessing = false;
    this.isSpeaking = false;

    this.mediaStream = null;
    this.inputAudioCtx = null;
    this.inputSource = null;
    this.workletNode = null;
    this.scriptNode = null;
    this.workletUrl = null;

    this.outputAudioCtx = null;
    this.outputGainNode = null;
    this.nextPlayTime = 0;
    this.activeSources = new Set();

    this.resumptionHandle = "";
    this.reconnectCount = 0;
    this.manualDisconnect = false;
    this.connectionGeneration = 0;
    this.connectPromise = null;
    this.micStartPromise = null;
    this.micGeneration = 0;
    this.greetingPromise = null;
    this.sessionMeta = null;
    this.greetedOnCurrentSession = false;
  }

  emitState() {
    this.onStateChange({
      connectionState: this.connectionState,
      micActive: this.micActive,
      speakerMuted: this.speakerMuted,
      isProcessing: this.isProcessing,
      isSpeaking: this.isSpeaking,
    });
  }

  setLanguage(language) {
    this.language = language || "en";
  }

  async ensureOutputAudioContext() {
    if (this.outputAudioCtx && this.outputAudioCtx.state !== "closed") {
      if (this.outputAudioCtx.state === "suspended") {
        await this.outputAudioCtx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("AUDIO_OUTPUT_UNSUPPORTED");
    }
    this.outputAudioCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    this.outputGainNode = this.outputAudioCtx.createGain();
    this.outputGainNode.gain.value = this.speakerMuted ? 0 : 1;
    this.outputGainNode.connect(this.outputAudioCtx.destination);
    this.nextPlayTime = this.outputAudioCtx.currentTime;
  }

  setSpeakerMuted(muted) {
    this.speakerMuted = Boolean(muted);
    if (this.outputGainNode && this.outputAudioCtx) {
      this.outputGainNode.gain.setValueAtTime(
        this.speakerMuted ? 0 : 1,
        this.outputAudioCtx.currentTime,
      );
    }
    this.emitState();
  }

  clearPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-ended nodes
      }
    }
    this.activeSources.clear();
    if (this.outputAudioCtx) {
      this.nextPlayTime = this.outputAudioCtx.currentTime;
    }
    this.isSpeaking = false;
    this.emitState();
  }

  closeOutputAudioContext() {
    if (this.outputAudioCtx && this.outputAudioCtx.state !== "closed") {
      try {
        this.outputAudioCtx.close();
      } catch {
        // Ignore already-closed contexts
      }
    }
    this.outputAudioCtx = null;
    this.outputGainNode = null;
  }

  async playPcm24kChunk(base64Data) {
    if (!base64Data) return;
    await this.ensureOutputAudioContext();
    const bytes = base64ToUint8Array(base64Data);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const audioBuffer = this.outputAudioCtx.createBuffer(1, sampleCount, OUTPUT_SAMPLE_RATE);
    const channel = audioBuffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      channel[i] = view.getInt16(i * 2, true) / 32768;
    }

    const source = this.outputAudioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputGainNode);

    const startTime = Math.max(this.outputAudioCtx.currentTime + 0.01, this.nextPlayTime);
    this.nextPlayTime = startTime + audioBuffer.duration;
    this.activeSources.add(source);
    this.isSpeaking = true;
    this.isProcessing = false;
    this.emitState();

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.isSpeaking = false;
        this.emitState();
      }
    };
    source.start(startTime);
  }

  async connect({ speakGreeting = false } = {}) {
    if (this.connectPromise) {
      return this.connectPromise;
    }

    const generation = this.connectionGeneration;
    const promise = this._connect({ speakGreeting, generation });
    this.connectPromise = promise;
    try {
      return await promise;
    } finally {
      if (this.connectPromise === promise) {
        this.connectPromise = null;
      }
    }
  }

  async _connect({ speakGreeting = false, generation }) {
    if (generation !== this.connectionGeneration) {
      return false;
    }

    this.manualDisconnect = false;
    this.connectionState = this.reconnectCount > 0 ? "reconnecting" : "connecting";
    this.emitState();

    let tokenData;
    try {
      const res = await apiRequest("/voice/token", {
        method: "POST",
        body: JSON.stringify({
          portalRole: this.portalRole,
          language: this.language,
        }),
      });
      tokenData = res.data;
      this.sessionMeta = tokenData;
    } catch (err) {
      this.connectionState = "error";
      this.emitState();
      const mappedCode =
        err?.code === "REQUEST_FAILED" || err?.status === 0
          ? "BACKEND_UNREACHABLE"
          : err?.code || "LIVE_TOKEN_FAILED";
      this.onError(mappedCode, err?.message || "");
      return false;
    }

    if (generation !== this.connectionGeneration) {
      return false;
    }

    this.closeWebSocketOnly();
    this.greetedOnCurrentSession = false;

    return new Promise((resolve) => {
      let settled = false;
      const ws = new WebSocket(tokenData.websocketUrl);
      this.ws = ws;

      const failConnect = (code, msg) => {
        if (!settled) {
          settled = true;
          this.connectionState = "error";
          this.emitState();
          this.onError(code, msg);
          resolve(false);
        }
      };

      ws.onopen = () => {
        if (generation !== this.connectionGeneration) {
          ws.close(1000, "Client replaced session");
          return;
        }
        const setupPayload = {
          setup: {
            model: tokenData.model.startsWith("models/")
              ? tokenData.model
              : `models/${tokenData.model}`,
            ...(this.resumptionHandle
              ? { sessionResumption: { handle: this.resumptionHandle } }
              : { sessionResumption: {} }),
          },
        };
        ws.send(JSON.stringify(setupPayload));
      };

      ws.onmessage = async (event) => {
        if (generation !== this.connectionGeneration) return;
        try {
          const text =
            typeof event.data === "string"
              ? event.data
              : event.data instanceof Blob
                ? await event.data.text()
                : "";
          if (!text) return;
          const msg = JSON.parse(text);

          if (msg.setupComplete) {
            this.connectionState = "connected";
            this.reconnectCount = 0;
            this.emitState();
            if (!settled) {
              settled = true;
              resolve(true);
            }
            if (speakGreeting && !this.greetedOnCurrentSession) {
              this.greetedOnCurrentSession = true;
              this.sendGreetingTurn(tokenData.greetingText);
            }
            return;
          }

          if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate?.newHandle) {
            this.resumptionHandle = msg.sessionResumptionUpdate.newHandle;
          }

          if (msg.goAway) {
            // Proactively reconnect with fresh session / handle when GoAway arrives
            this.scheduleReconnect();
            return;
          }

          if (msg.toolCall?.functionCalls?.length) {
            this.isProcessing = true;
            this.emitState();
            await this.handleToolCalls(msg.toolCall.functionCalls);
          }

          const sc = msg.serverContent;
          if (sc) {
            if (sc.interrupted) {
              this.clearPlaybackQueue();
            }
            if (sc.inputTranscription?.text) {
              this.onCaption("user", sc.inputTranscription.text);
            }
            if (sc.outputTranscription?.text) {
              this.onCaption("assistant", sc.outputTranscription.text);
            }
            if (sc.modelTurn?.parts) {
              for (const part of sc.modelTurn.parts) {
                if (part.inlineData?.data && String(part.inlineData.mimeType || "").startsWith("audio/")) {
                  await this.playPcm24kChunk(part.inlineData.data);
                }
              }
            }
            if (sc.turnComplete) {
              this.isProcessing = false;
              this.emitState();
            }
          }
        } catch {
          // Ignore malformed non-fatal frame
        }
      };

      ws.onerror = () => {
        failConnect("WEBSOCKET_ERROR", "Unable to maintain Gemini Live voice connection.");
      };

      ws.onclose = (ev) => {
        if (generation !== this.connectionGeneration) return;
        if (this.ws === ws) {
          this.ws = null;
        }
        if (!settled) {
          failConnect("WEBSOCKET_CLOSED", ev?.reason || "Live session closed before setup completed.");
          return;
        }
        if (!this.manualDisconnect && this.micActive && this.reconnectCount < MAX_RECONNECT_ATTEMPTS) {
          this.scheduleReconnect();
        } else if (!this.manualDisconnect) {
          this.connectionState = "disconnected";
          this.isProcessing = false;
          this.emitState();
          this.stopMicrophone();
          this.clearPlaybackQueue();
          this.closeOutputAudioContext();
        }
      };
    });
  }

  async activate() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      const connected = await this.connect({ speakGreeting: false });
      if (!connected) return false;
    }

    if (this.greetedOnCurrentSession) {
      return true;
    }
    if (this.greetingPromise) {
      return this.greetingPromise;
    }

    const promise = (async () => {
      try {
        await this.ensureOutputAudioContext();
        const greetingText = this.sessionMeta?.greetingText;
        if (!greetingText) {
          throw new Error("GREETING_UNAVAILABLE");
        }
        if (this.sendGreetingTurn(greetingText)) {
          this.greetedOnCurrentSession = true;
          return true;
        }
        return false;
      } catch (error) {
        this.onError(
          error?.message === "AUDIO_OUTPUT_UNSUPPORTED"
            ? "AUDIO_OUTPUT_UNSUPPORTED"
            : "GREETING_FAILED",
          error?.message || "Unable to play the welcome greeting.",
        );
        return false;
      } finally {
        if (this.greetingPromise === promise) {
          this.greetingPromise = null;
        }
      }
    })();
    this.greetingPromise = promise;
    return promise;
  }

  sendGreetingTurn(greetingText) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.isProcessing = true;
    this.emitState();
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: `Please greet the farmer aloud now in the configured language: "${greetingText}"`,
                },
              ],
            },
          ],
          turnComplete: true,
        },
      }),
    );
    return true;
  }

  async handleToolCalls(functionCalls) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const responses = [];
    for (const call of functionCalls) {
      let resultPayload;
      try {
        resultPayload = await this.onToolCall({
          id: call.id,
          name: call.name,
          args: call.args ?? {},
        });
      } catch (err) {
        resultPayload = { ok: false, error: err?.message || "TOOL_EXECUTION_FAILED" };
      }
      responses.push({
        id: call.id,
        name: call.name,
        response: { output: resultPayload },
      });
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          toolResponse: {
            functionResponses: responses,
          },
        }),
      );
    }
  }

  scheduleReconnect() {
    if (this.manualDisconnect) return;
    if (this.reconnectCount >= MAX_RECONNECT_ATTEMPTS) {
      this.connectionState = "error";
      this.emitState();
      this.onError("SESSION_EXPIRED", "Voice session disconnected. Tap Reconnect to continue.");
      this.stopMicrophone();
      this.clearPlaybackQueue();
      this.closeOutputAudioContext();
      return;
    }
    this.reconnectCount += 1;
    this.connectionState = "reconnecting";
    this.emitState();
    setTimeout(() => {
      if (!this.manualDisconnect) {
        this.connect({ speakGreeting: false });
      }
    }, 600);
  }

  async startMicrophone() {
    if (this.micActive) return true;
    if (this.micStartPromise) {
      return this.micStartPromise;
    }

    const generation = this.micGeneration;
    const promise = this._startMicrophone(generation);
    this.micStartPromise = promise;
    try {
      return await promise;
    } finally {
      if (this.micStartPromise === promise) {
        this.micStartPromise = null;
      }
    }
  }

  async _startMicrophone(generation) {
    if (this.micActive) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onError("MIC_UNSUPPORTED", "Microphone capture is not supported in this browser.");
      return false;
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: TARGET_INPUT_SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      this.onError(
        denied ? "MIC_PERMISSION_DENIED" : "MIC_CAPTURE_FAILED",
        err?.message || "Unable to access microphone.",
      );
      return false;
    }

    if (generation !== this.micGeneration) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore already-stopped tracks
        }
      }
      this.mediaStream = null;
      return false;
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      const ok = await this.connect({ speakGreeting: false });
      if (!ok) {
        this.stopMicrophone();
        return false;
      }
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.inputAudioCtx = new AudioCtx();
    if (this.inputAudioCtx.state === "suspended") {
      await this.inputAudioCtx.resume();
    }

    this.inputSource = this.inputAudioCtx.createMediaStreamSource(this.mediaStream);

    const sendPcmBuffer = (arrayBuffer) => {
      if (!this.micActive || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const base64 = arrayBufferToBase64(arrayBuffer);
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              mimeType: "audio/pcm;rate=16000",
              data: base64,
            },
          },
        }),
      );
    };

    if (this.inputAudioCtx.audioWorklet && typeof Blob !== "undefined") {
      try {
        const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: "application/javascript" });
        this.workletUrl = URL.createObjectURL(blob);
        await this.inputAudioCtx.audioWorklet.addModule(this.workletUrl);
        this.workletNode = new AudioWorkletNode(this.inputAudioCtx, "kc-pcm16-capture", {
          processorOptions: { targetSampleRate: TARGET_INPUT_SAMPLE_RATE },
        });
        this.workletNode.port.onmessage = (e) => sendPcmBuffer(e.data);
        this.inputSource.connect(this.workletNode);
        this.workletNode.connect(this.inputAudioCtx.destination);
      } catch {
        this.setupScriptProcessorFallback(sendPcmBuffer);
      }
    } else {
      this.setupScriptProcessorFallback(sendPcmBuffer);
    }

    this.micActive = true;
    this.emitState();
    return true;
  }

  setupScriptProcessorFallback(sendPcmBuffer) {
    const bufferSize = 4096;
    this.scriptNode = this.inputAudioCtx.createScriptProcessor(bufferSize, 1, 1);
    const inRate = this.inputAudioCtx.sampleRate || 48000;
    this.scriptNode.onaudioprocess = (event) => {
      const floatData = event.inputBuffer.getChannelData(0);
      const int16 = downsampleToInt16(floatData, inRate, TARGET_INPUT_SAMPLE_RATE);
      sendPcmBuffer(int16.buffer);
    };
    this.inputSource.connect(this.scriptNode);
    this.scriptNode.connect(this.inputAudioCtx.destination);
  }

  stopMicrophone() {
    this.micGeneration += 1;
    this.micActive = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      } catch {
        // Ignore send errors on teardown
      }
    }

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore
      }
      this.workletNode = null;
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    if (this.scriptNode) {
      try {
        this.scriptNode.onaudioprocess = null;
        this.scriptNode.disconnect();
      } catch {
        // Ignore
      }
      this.scriptNode = null;
    }
    if (this.inputSource) {
      try {
        this.inputSource.disconnect();
      } catch {
        // Ignore
      }
      this.inputSource = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this.mediaStream = null;
    }
    if (this.inputAudioCtx && this.inputAudioCtx.state !== "closed") {
      try {
        this.inputAudioCtx.close();
      } catch {
        // Ignore
      }
      this.inputAudioCtx = null;
    }

    this.emitState();
  }

  closeWebSocketOnly() {
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close(1000, "Client closed");
        }
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  disconnectAll() {
    this.manualDisconnect = true;
    this.connectionGeneration += 1;
    this.connectPromise = null;
    this.micStartPromise = null;
    this.greetingPromise = null;
    this.stopMicrophone();
    this.clearPlaybackQueue();
    this.closeWebSocketOnly();
    this.closeOutputAudioContext();
    this.resumptionHandle = "";
    this.reconnectCount = 0;
    this.greetedOnCurrentSession = false;
    this.connectionState = "disconnected";
    this.isProcessing = false;
    this.isSpeaking = false;
    this.emitState();
  }
}
