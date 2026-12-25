; Lo que electron-builder no hace por su cuenta. makensis trata cualquier aviso como un error.

!macro customInstall
  ; La app también lo registra al abrirse, con estos mismos valores; así funciona desde el principio.
  WriteRegStr HKCU "Software\Classes\rice-anime" "" "URL:rice-anime"
  WriteRegStr HKCU "Software\Classes\rice-anime" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\rice-anime\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  ; El acceso del escritorio lo acaba de crear la plantilla, que también lo quita al desinstalar. Solo
  ; se pregunta la primera vez: al actualizar o reinstalar se respeta lo que haya. En una instalación
  ; silenciosa se queda, salvo con --no-desktop-shortcut.
  ${ifNot} ${Silent}
  ${andIf} $keepShortcuts == "false"
  ${andIfNot} ${isUpdated}
  ${andIf} ${FileExists} "$newDesktopLink"
    MessageBox MB_YESNO|MB_ICONQUESTION "¿Quieres un acceso a rice-anime en el escritorio?" /SD IDYES IDYES keepDesktopLink
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
    keepDesktopLink:
  ${endIf}
!macroend
