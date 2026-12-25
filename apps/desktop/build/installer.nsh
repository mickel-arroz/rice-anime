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

; Desinstalar y actualizar borran entera la carpeta de instalación. Con /D se puede elegir otra: si ya
; tenía archivos y la app no estaba en ella, se perderían.
!macro customInit
  !insertmacro GetDParameter $R0
  ${if} $R0 != ""
  ${andIfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${DirState} "$INSTDIR" $R1
    ${if} $R1 == 1
      MessageBox MB_OK|MB_ICONEXCLAMATION "La carpeta $INSTDIR ya tiene archivos. Elige una vacía." /SD IDOK
      SetErrorLevel 2
      Quit
    ${endIf}
  ${endIf}
!macroend

!ifdef BUILD_UNINSTALLER
  !include "LogicLib.nsh"

  ; "true" si alguien está desinstalando a mano. ${Silent} no lo dice: en un instalador de un clic, la
  ; plantilla pasa a modo silencioso después de su primera pregunta.
  Var isAttended

  ; Prepara una carpeta para borrarla con RMDir /r, que entra en los enlaces a otras carpetas y borra
  ; también lo que hay allí. Quita esos enlaces, sin tocar adónde llevan, y busca Episodios.
  ; Recibe la ruta en la pila y deja en ella lo que impide borrar la carpeta, o "" si se puede.
  Function un.prepareToDelete
    Exch $R0 ; la carpeta
    Push $R1 ; la búsqueda
    Push $R2 ; el nombre de lo que hay
    Push $R3 ; su ruta
    Push $R4 ; sus atributos
    Push $R5 ; lo que impide borrar
    StrCpy $R5 ""

    FindFirst $R1 $R2 "$R0\*.*"
    ${doWhile} $R2 != ""
      ${if} $R2 != "."
      ${andIf} $R2 != ".."
        StrCpy $R3 "$R0\$R2"
        StrCpy $R4 $R2 "" -4
        ${if} $R4 == ".mp4"
          StrCpy $R5 $R3
          ${break}
        ${endIf}
        StrCpy $R4 $R2 "" -5
        ${if} $R4 == ".part"
          StrCpy $R5 $R3
          ${break}
        ${endIf}

        System::Call 'kernel32::GetFileAttributes(t R3)i.R4'
        IntOp $R2 $R4 & 0x400 ; FILE_ATTRIBUTE_REPARSE_POINT
        IntOp $R4 $R4 & 0x10 ; FILE_ATTRIBUTE_DIRECTORY
        ${if} $R2 != 0
          ${if} $R4 != 0
            RMDir "$R3"
          ${else}
            Delete "$R3"
          ${endIf}
          System::Call 'kernel32::GetFileAttributes(t R3)i.R4'
          ${if} $R4 != -1
            StrCpy $R5 $R3
            ${break}
          ${endIf}
        ${elseIf} $R4 != 0
          Push $R3
          Call un.prepareToDelete
          Pop $R5
          ${if} $R5 != ""
            ${break}
          ${endIf}
        ${endIf}
      ${endIf}
      FindNext $R1 $R2
    ${loop}
    FindClose $R1

    StrCpy $R0 $R5
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Exch $R0
  FunctionEnd

  ; Borra una carpeta de la app, salvo que dentro haya algo que lo impida. Si ella misma es un enlace, la
  ; de verdad puede tener más cosas: se deja. Recibe la ruta en la pila.
  Function un.deleteOwnFolder
    Exch $R0 ; la carpeta
    Push $R1 ; sus atributos, y después lo que impide borrarla

    System::Call 'kernel32::GetFileAttributes(t R0)i.R1'
    IntOp $R1 $R1 & 0x400 ; FILE_ATTRIBUTE_REPARSE_POINT
    ${if} $R1 == 0
      Push $R0
      Call un.prepareToDelete
      Pop $R1
      ${if} $R1 == ""
        RMDir /r "$R0"
      ${endIf}
    ${endIf}

    Pop $R1
    Pop $R0
  FunctionEnd
!endif

!macro customUnInit
  ; Los datos solo se borran si alguien responde que sí. Esta opción de la plantilla lo haría sin
  ; preguntar, y sin mirar adónde llevan los enlaces.
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--delete-app-data" $R1
  ${ifNot} ${Errors}
    SetErrorLevel 2
    Quit
  ${endIf}
!macroend

; Se ejecuta antes de quitar nada. Al actualizar o reinstalar, el instalador nuevo llama a este
; desinstalador con --updated: entonces no se toca nada del Usuario. Los accesos los quita la plantilla.
!macro customUnInstall
  StrCpy $isAttended "false"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/S" $R1
  ${if} ${Errors}
  ${andIfNot} ${isUpdated}
    StrCpy $isAttended "true"
  ${endIf}

  Push "$INSTDIR"
  Call un.prepareToDelete
  Pop $R0
  ${if} $R0 != ""
    ${if} $isAttended == "true"
      MessageBox MB_OK|MB_ICONEXCLAMATION|MB_SETFOREGROUND "No se desinstaló nada: se borraría también esto, que no es de la app.$\r$\n$\r$\n$R0$\r$\n$\r$\nMuévelo a otra carpeta y vuelve a desinstalar."
    ${endIf}
    SetErrorLevel 2
    Quit
  ${endIf}

  ${ifNot} ${isUpdated}
    ; Lo que anota Electron para "Iniciar con el sistema", y si está desactivado en Windows.
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "rice-anime"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "rice-anime"
    DeleteRegKey HKCU "Software\Classes\rice-anime"

    ; Las actualizaciones descargadas.
    Push "$LOCALAPPDATA\rice-anime-updater"
    Call un.deleteOwnFolder
  ${endIf}

  ${if} $isAttended == "true"
  ${andIf} ${FileExists} "$APPDATA\rice-anime\*.*"
    ; Sin /SD: con él, en modo silencioso, se respondería sola.
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2|MB_SETFOREGROUND "¿Borrar también los datos de rice-anime en esta computadora?$\r$\n$\r$\nSon tu sesión, los ajustes y la cola de Descargas. Si los dejas, seguirán ahí al volver a instalar la app.$\r$\n$\r$\nTu Carpeta raíz y los Episodios descargados no se tocan." IDNO keepData

    Push "$APPDATA\rice-anime"
    Call un.deleteOwnFolder
    ${if} ${FileExists} "$APPDATA\rice-anime\*.*"
      MessageBox MB_OK|MB_ICONEXCLAMATION|MB_SETFOREGROUND "No se borraron todos los datos. Revisa lo que queda en esta carpeta y bórrala a mano:$\r$\n$\r$\n$APPDATA\rice-anime"
    ${endIf}
    keepData:
  ${endIf}
!macroend
