"""Genera las voces de la radio en este ordenador, sin servicios de pago ni conexión.

    node scripts/voces.mjs catalogo.json
    python3 scripts/voces.py catalogo.json CARPETA_MODELOS src/assets/voces [CARPETA_WHISPER] [trozo/total]

Son voces SINTÉTICAS (Piper), no grabaciones de personas. Los modelos no van en el repositorio: nombres, autores y licencias en
Docs/RECURSOS.md. Con Whisper cada frase se transcribe y, si no se entiende, se repite con otra entonación.
No toca los archivos que ya existan: una grabación propia con el mismo nombre se respeta. Requiere piper-tts, numpy y ffmpeg.
"""
import difflib, json, os, re, subprocess, sys, unicodedata
import numpy as np
from piper_tts import PiperVoice, SynthesisConfig

cat, models, out = sys.argv[1:4]; asr = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] != '-' else None
part, total = map(int, sys.argv[5].split('/')) if len(sys.argv) > 5 else (0, 1)
# quién: modelo, hablante, tono (1 = original), duración (menos = más rápido)
CAST = {
    'Central': ('sharvard', 1, 1.0, .92), 'Megafonía': ('sharvard', 1, .98, 1.02), 'Operadora': ('sharvard', 1, 1.04, .98), 'Pasajera': ('sharvard', 1, 1.09, .95),
    'Sanitario': ('ald', 0, .95, .98), 'Equipo médico': ('sharvard', 1, .93, .95), 'Puesto médico': ('sharvard', 1, .93, .95),
    'Tú': ('davefx', 0, 1.0, .92), 'Bravo': ('ald', 0, 1.0, .92), 'Charlie': ('claude', 0, 1.0, .92), 'Apoyo': ('claude', 0, .95, .95),
    'Piloto': ('sharvard', 0, .93, .92), 'Ambulancia': ('sharvard', 0, 1.05, .93), 'Pasajero': ('sharvard', 0, .9, 1.0), 'Remontes': ('ald', 0, .91, .95),
    'Mecánico': ('ald', 0, .89, 1.0), 'Compañero': ('ald', 0, 1.06, .93), 'Accidentado': ('davefx', 0, 1.05, 1.06), 'Accidentada': ('claude', 0, 1.04, 1.06),
}
FACE = {'Tú', 'Operadora', 'Mecánico', 'Sanitario', 'Equipo médico', 'Compañero', 'Accidentado', 'Accidentada', 'Pasajera', 'Pasajero'}
plain = lambda s: re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode()).strip()
path = lambda n: next(os.path.join(d, f) for d, _, fs in os.walk(models) for f in fs if f.endswith('.onnx') and n in f)
loaded = {}
def voice(n):
    if n not in loaded: loaded[n] = PiperVoice.load(path(n))
    return loaded[n]
hear = None
if asr:
    import sherpa_onnx
    r = sherpa_onnx.OfflineRecognizer.from_whisper(encoder=f'{asr}/small-encoder.int8.onnx', decoder=f'{asr}/small-decoder.int8.onnx', tokens=f'{asr}/small-tokens.txt', language='es', task='transcribe', num_threads=2)
    def hear(x, sr):
        s = r.create_stream(); s.accept_waveform(sr, np.concatenate([np.zeros(sr // 3, 'f4'), x, np.zeros(sr // 2, 'f4')])); r.decode_stream(s); return s.result.text.strip()

def trim(x, sr):  # sin comerse la consonante inicial: «Pista» sonaba a «Vista»
    n = sr // 100; e = np.array([np.sqrt(np.mean(x[i:i + n] ** 2)) for i in range(0, len(x) - n, n)]); k = np.where(e > max(.0025, e.max() * .012))[0]
    x = x[max(0, k[0] - 4) * n:(k[-1] + 5) * n].copy(); f = sr // 100; x[:f] *= np.linspace(0, 1, f); x[-f * 2:] *= np.linspace(1, 0, f * 2); return x
def level(x):  # mismo volumen percibido para todas; pico limitado con suavidad
    a = np.abs(x); x = x * (.13 / np.sqrt(np.mean(x[a > a.max() * .05] ** 2))); return np.tanh(x * 1.1) / 1.1

rows = json.load(open(cat))[part::total]; os.makedirs(out, exist_ok=True); report = []
for q in rows:
    f = os.path.join(out, q['id'] + '.mp3')
    if os.path.exists(f): continue
    m, spk, pitch, slow = CAST[q['who']]; v = voice(m); sr = v.config.sample_rate; best = None
    for t in range(6 if hear else 1):
        c = SynthesisConfig(speaker_id=spk if v.config.num_speakers > 1 else None, length_scale=slow * pitch * (1 + .05 * t), noise_scale=[.62, .5, .4, .7, .3, .55][t], noise_w_scale=[.75, .6, .5, .8, .3, .4][t])
        text = q['text'] if re.search(r'[.!?]$', q['text']) else q['text'] + '.'
        x = level(trim(np.concatenate([a.audio_float_array for a in v.synthesize(text, c)]).astype('f4'), sr))
        got = hear(x, sr) if hear else ''; k = difflib.SequenceMatcher(None, plain(got), plain(text)).ratio() if hear else 1
        if best is None or k > best[0]: best = (k, x, got)
        if k > .93: break
    k, x, got = best; rate, br = (22050, '40k') if q['who'] in FACE else (16000, '32k')
    # el tono se cambia al remuestrear: la duración ya se compensó al sintetizar
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(int(sr * pitch)), '-ac', '1', '-i', '-', '-ar', str(rate), '-b:a', br, '-map_metadata', '-1', f], input=x.astype('f4').tobytes(), check=True)
    report.append({**q, 'sec': round(len(x) / sr / pitch, 2), 'score': round(k, 3), 'heard': got}); print(f'{k:.2f}', q['who'], '|', q['text'], '|', got, flush=True)
if hear: json.dump(report, open(f'{cat}.{part}.informe.json', 'w'), ensure_ascii=False, indent=1)
# duración real de cada archivo: con ella se sabe cuánto ocupa un mensaje en la radio
if part == 0:
    def length(f): return round(len(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 's16le', '-ar', '8000', '-ac', '1', '-'], capture_output=True, check=True).stdout) / 16000, 2)
    json.dump({f.rsplit('.', 1)[0]: length(os.path.join(out, f)) for f in sorted(os.listdir(out)) if not f.endswith('.json')}, open(os.path.join(out, 'duraciones.json'), 'w'), separators=(',', ':'))
