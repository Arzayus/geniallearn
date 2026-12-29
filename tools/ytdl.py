# Descarga videos (Instagram, YouTube, Facebook) con yt-dlp. Se ejecuta con venvrun.py.
import sys
import yt_dlp

sys.exit(yt_dlp.main(sys.argv[1:]))
