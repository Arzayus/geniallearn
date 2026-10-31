# Ejecuta un script con los paquetes del entorno tools/whisper usando el Python base.
# (Windows Smart App Control bloquea el python.exe del entorno, pero no el Python base.)
import os
import runpy
import site
import sys

here = os.path.dirname(os.path.abspath(__file__))
site.addsitedir(os.path.join(here, "whisper", "Lib", "site-packages"))
script = os.path.abspath(sys.argv[1])
sys.argv = sys.argv[1:]
sys.path.insert(0, os.path.dirname(script))
runpy.run_path(script, run_name="__main__")
