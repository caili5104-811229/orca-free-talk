// Fixed Python program. No conversation content is passed on the command line.
export const asr = String.raw`
import base64, collections, os, sys, threading, wave, time
from pathlib import Path
import numpy as np
import sherpa_onnx
import webrtcvad

def emit(tag, text=""):
    print(tag + ":" + base64.b64encode(text.encode()).decode(), flush=True)

root = Path(sys.argv[1])
rec = sherpa_onnx.OfflineRecognizer.from_sense_voice(
    model=str(root/"model.int8.onnx"), tokens=str(root/"tokens.txt"),
    language="auto", use_itn=True, num_threads=3)
vad = webrtcvad.Vad(2)
lead = collections.deque(maxlen=10)
votes = collections.deque(maxlen=5)
frames, quiet, count = [], 0, 0

def consume(chunk):
    global frames, quiet, count
    pcm = np.frombuffer(chunk,dtype="<i2").astype(np.float32)
    spoken = vad.is_speech(chunk,16000) and np.mean(pcm*pcm)>100**2
    if not frames:
        lead.append(chunk)
        votes.append(spoken)
        if sum(votes)<3: return
        frames = list(lead)
        lead.clear()
        votes.clear()
        emit("cut")
        count,quiet=3,0
        return
    frames.append(chunk)
    quiet=0 if spoken else quiet+1
    count+=int(spoken)
    if quiet<16 and len(frames)<800: return
    emit("endpoint",str(int(time.time()*1000)-30*quiet))
    samples=np.frombuffer(b"".join(frames),dtype="<i2").astype(np.float32)/32768
    frames=[]
    if count<6:
        emit("reject")
        return
    stream=rec.create_stream()
    # Preserve acoustic context without waiting for another 390 ms of real silence.
    stream.accept_waveform(16000,np.pad(samples,(0,6240)))
    rec.decode_stream(stream)
    text=stream.result.text.strip()
    if not text:
        emit("reject")
    else:
        emit("draft" if count<10 or quiet<16 or np.max(np.abs(samples))<0.015 else "text",text)

if len(sys.argv)>2:
    with wave.open(sys.argv[2],"rb") as f:
        assert (f.getframerate(), f.getnchannels(), f.getsampwidth())==(16000,1,2)
        while chunk:=f.readframes(480): consume(chunk.ljust(960,b"\0"))
        for _ in range(40): consume(bytes(960))
else:
    import sounddevice as sd
    def monitor():
        sys.stdin.buffer.read(1)
        os._exit(0)
    threading.Thread(target=monitor, daemon=True).start()
    with sd.RawInputStream(samplerate=16000,channels=1,dtype="int16",blocksize=480,latency="high") as mic:
        emit("ready")
        while True:
            data,overflow=mic.read(480)
            if overflow:
                frames.clear()
                votes.clear()
                lead.clear()
                emit("overflow")
            consume(bytes(data))
`
