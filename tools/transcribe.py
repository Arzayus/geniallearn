"""Transcribe un audio o video con faster-whisper y escribe JSON con segmentos.

Uso: python transcribe.py <archivo> <salida.json> [idioma]
Imprime "PROGRESS 0.42" mientras avanza para que el servidor muestre el avance.
"""
import json
import os
import sys
import threading
import time
import glob


_dll_handles = []  # hay que conservarlos: si se liberan, Windows olvida la carpeta


def add_cuda_dlls():
    # Las DLL de CUDA vienen en los paquetes nvidia-* dentro del entorno.
    base = os.path.join(os.path.dirname(sys.executable), "..", "Lib", "site-packages", "nvidia")
    for d in glob.glob(os.path.join(base, "*", "bin")):
        try:
            _dll_handles.append(os.add_dll_directory(os.path.abspath(d)))
        except OSError:
            pass
        os.environ["PATH"] = os.path.abspath(d) + os.pathsep + os.environ.get("PATH", "")
    # CTranslate2 busca cuBLAS por nombre; si ya está cargada en el proceso, la encuentra.
    # Windows (Control inteligente de aplicaciones) puede bloquear la copia del entorno,
    # así que se prueban otras carpetas con copias que el sistema sí acepta.
    import ctypes

    candidates = [
        os.environ.get("GL_CUDA_DIR", ""),
        r"C:\Program Files\ASUS\AICreator_pytorch\_internal\torch\lib",
        os.path.join(base, "cublas", "bin"),
    ]
    for d in filter(None, candidates):
        try:
            _dll_handles.append(os.add_dll_directory(os.path.abspath(d)))
            ctypes.WinDLL(os.path.join(d, "cublasLt64_12.dll"))
            ctypes.WinDLL(os.path.join(d, "cublas64_12.dll"))
            break
        except OSError:
            continue
    for dll in glob.glob(os.path.join(base, "cudnn", "bin", "cudnn64_*.dll")):
        try:
            ctypes.WinDLL(os.path.abspath(dll))
        except OSError:
            pass


MODEL = os.environ.get("GL_WHISPER_MODEL", "mobiuslabsgmbh/faster-whisper-large-v3-turbo")


def load_model():
    from faster_whisper import WhisperModel

    try:
        return WhisperModel(MODEL, device="cuda", compute_type="float16", local_files_only=True), "cuda"
    except Exception as e:  # sin GPU utilizable: procesador
        print(f"INFO GPU no disponible ({e}); usando CPU", flush=True)
        return WhisperModel(MODEL, device="cpu", compute_type="int8", local_files_only=True), "cpu"


def watch_parent():
    """Si Genial Learn se cierra, su tubería se corta: se termina aquí para no dejar la tarjeta gráfica ocupada."""

    def wait():
        try:
            sys.stdin.buffer.read()
        finally:
            os._exit(3)

    threading.Thread(target=wait, daemon=True).start()


def main():
    if os.environ.get("GL_WATCH_PARENT"):
        watch_parent()
    src, out = sys.argv[1], sys.argv[2]
    lang = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "auto" else None
    add_cuda_dlls()
    t0 = time.time()
    model, device = load_model()

    def run(m):
        segments, info = m.transcribe(src, language=lang, beam_size=5, vad_filter=True, condition_on_previous_text=False)
        total = info.duration or 1
        out = []
        for s in segments:
            out.append({"s": round(s.start, 2), "e": round(s.end, 2), "t": s.text.strip()})
            print(f"PROGRESS {min(s.end / total, 1):.3f}", flush=True)
        return out, info

    try:
        res, info = run(model)
    except RuntimeError as e:
        # La GPU puede fallar al usarse (p. ej. cuBLAS bloqueado por Windows): seguir con el procesador.
        if device != "cuda":
            raise
        print(f"INFO GPU falló ({e}); reintentando en CPU", flush=True)
        from faster_whisper import WhisperModel

        model, device = WhisperModel(MODEL, device="cpu", compute_type="int8", local_files_only=True), "cpu"
        res, info = run(model)
    data = {"lang": info.language, "duration": info.duration, "device": device, "seconds": round(time.time() - t0, 1), "segments": res}
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
