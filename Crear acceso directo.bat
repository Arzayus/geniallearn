@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Genial Learn.lnk')); $s.TargetPath=(Join-Path '%~dp0' 'Genial Learn.bat'); $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.IconLocation='%SystemRoot%\System32\imageres.dll,186'; $s.Description='Abrir Genial Learn'; $s.Save()"
echo Listo: se creo "Genial Learn" en tu escritorio.
pause
