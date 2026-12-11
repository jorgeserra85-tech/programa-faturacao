; Caixa Cozinha do Ave  (AutoHotkey v1.1)  - versao 16
; Ao ligar o PC (pela Tarefa agendada, como administrador):
;   1) abre a caixa nova em modo KIOSK (ecra inteiro) para trabalhar
;   1b) abre uma segunda janela da caixa ESCONDIDA (fica sempre aberta para imprimir
;       os pedidos dos telemoveis, mesmo quando se fecha a caixa do ecra)
;   2) arranca o imprimir-talao.bat como administrador, ESCONDIDO junto ao relogio
;   O Wintouch NAO e escondido (fica normal, na barra de tarefas).
; Icone junto ao relogio: um clique mostra/esconde a janela da impressao (talao).
;   F12             = mostra o Wintouch
;   F11             = volta a caixa nova (o Wintouch fica por tras, sem minimizar)
;   F10             = diagnostico das janelas do Wintouch
;   Ctrl + Alt + Q  = desliga o script (a impressao volta a aparecer)
;
; ===================== CONFIGURAR EM CADA PC =====================
; PC da caixa:  NOME_POSTO := ""
; POS2 / POS3:  NOME_POSTO := "POS2-PC"   (o mesmo nome que esta em
;               Backoffice > Configuracoes > "Nome deste PC" nesse PC)
global NOME_POSTO := "POS2-PC"
; =================================================================
#Persistent
#SingleInstance Force
#NoEnv
; o imprimir-talao precisa de administrador: se o script nao arrancou assim, pede (UAC)
if !A_IsAdmin {
    try Run, *RunAs "%A_AhkPath%" "%A_ScriptFullPath%"
    ExitApp
}
SetTitleMatchMode, 2
SetWinDelay, -1
SetBatchLines, -1
global escondidas := []
global chromeEsc := []

; sem animacao de minimizar (troca mais rapida)
VarSetCapacity(ani, 8, 0), NumPut(8, ani, 0, "UInt"), NumPut(0, ani, 4, "Int")
DllCall("SystemParametersInfo", "UInt", 0x49, "UInt", 8, "Ptr", &ani, "UInt", 0x3)

; icone junto ao relogio: um clique mostra o Wintouch
Menu, Tray, NoStandard
Menu, Tray, Add, Mostrar Wintouch (F12), TrayWintouch
Menu, Tray, Add, Abrir caixa nova (F11), TrayCaixa
Menu, Tray, Add, Mostrar / esconder caixa da impressao, TrayCaixaEsc
Menu, Tray, Add, Mostrar / esconder impressao (talao), TrayImpressao
Menu, Tray, Add
Menu, Tray, Add, Sair do script, Sair
Menu, Tray, Default, Mostrar / esconder impressao (talao)
Menu, Tray, Click, 1
Menu, Tray, Tip, Caixa Cozinha do Ave - clique para ver a impressao (talao)
if FileExist(A_ScriptDir "\caixa.ico")
    Menu, Tray, Icon, %A_ScriptDir%\caixa.ico, 1, 1
OnExit, AoSair

; 2) imprimir-talao.bat escondido (procura na pasta do script, depois no ambiente de trabalho)
global janImp := ""
BAT := A_ScriptDir "\imprimir-talao.bat"
if !FileExist(BAT)
    BAT := A_Desktop "\imprimir-talao.bat"
if !FileExist(BAT)
    BAT := A_DesktopCommon "\imprimir-talao.bat"
if FileExist(BAT) {
    SplitPath, BAT, , pastaBat
    DetectHiddenWindows, On
    if WinExist("imprimir-talao ahk_exe cmd.exe") {
        janImp := WinExist("imprimir-talao ahk_exe cmd.exe")
        WinHide, ahk_id %janImp%
    } else {
        Run, %ComSpec% /k ""%BAT%"", %pastaBat%, Hide, pidImp
        WinWait, ahk_pid %pidImp%, , 10
        janImp := WinExist("ahk_pid " pidImp)
    }
    DetectHiddenWindows, Off
} else {
    TrayTip, Caixa, Nao encontrei o imprimir-talao.bat (ponha-o na pasta deste script)., 5
}


; 1) caixa nova: KIOSK para trabalhar + uma janela ESCONDIDA para imprimir sempre
;    A escondida usa um perfil do Chrome proprio (pasta chrome-impressao), por isso
;    a do ecra pode ser fechada e aberta outra vez em kiosk sem mexer na escondida.
;    A caixa garante que cada talao sai so uma vez, mesmo com as duas abertas.
global URL := "https://jorgeserra85-tech.github.io/programa-faturacao/"
global janEsc := ""
global lnkKiosk := A_ScriptDir "\caixa-kiosk.lnk"
chrome := A_ProgramFiles "\Google\Chrome\Application\chrome.exe"
if !FileExist(chrome)
    chrome := "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
if !FileExist(chrome)
    chrome := "C:\Program Files\Google\Chrome\Application\chrome.exe"
lnkEsc := A_ScriptDir "\caixa-escondida.lnk"
if (NOME_POSTO = "")
    URLESC := URL "?fila=1&imp=caixa"
else
    URLESC := URL "?fila=1&imp=posto&posto=" NOME_POSTO
perfil := A_ScriptDir "\chrome-impressao"
FileCreateShortcut, %chrome%, %lnkKiosk%, , --kiosk %URL%, Caixa Cozinha do Ave
FileCreateShortcut, %chrome%, %lnkEsc%, , --user-data-dir="%perfil%" --no-first-run --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --app=%URLESC%, Caixa Cozinha do Ave (impressao)

; a escondida (para imprimir)
DetectHiddenWindows, On
janEsc := WinExist("Caixa impressao ahk_exe chrome.exe")
DetectHiddenWindows, Off
if (!janEsc) {
    Run, explorer.exe "%lnkEsc%"
    WinWait, Caixa impressao ahk_exe chrome.exe, , 40
    janEsc := WinExist("Caixa impressao ahk_exe chrome.exe")
}
if (janEsc)
    WinHide, ahk_id %janEsc%
else
    janEsc := ""

; a do ecra (kiosk)
if !WinExist("Cozinha do Ave ahk_exe chrome.exe") {
    Sleep, 1500
    Run, explorer.exe "%lnkKiosk%"
}

return

; ---------- F12: Wintouch (dentro do Wintouch o F12 fica para o Wintouch) ----------
#IfWinNotActive ahk_exe wsir.frontoffice.exe
F12::Gosub, MostraWintouch
#IfWinNotActive

; ---------- F11: caixa nova (dentro do Chrome o F11 fica para o Chrome) ----------
#IfWinNotActive ahk_exe chrome.exe
F11::Gosub, MostraCaixa
#IfWinNotActive

^!q::ExitApp

; ---------- F10: diagnostico ----------
F10::
    DetectHiddenWindows, On
    WinGet, wl, List, ahk_exe wsir.frontoffice.exe
    txt := "Janelas do Wintouch: " wl "   (escondidas pelo script: " escondidas.Length() ")`n`n"
    Loop, %wl%
    {
        id := wl%A_Index%
        WinGetTitle, t, ahk_id %id%
        WinGetClass, k, ahk_id %id%
        WinGet, st, Style, ahk_id %id%
        WinGet, mm, MinMax, ahk_id %id%
        WinGetPos, x, y, w, h, ahk_id %id%
        vis := (st & 0x10000000) ? "VISIVEL" : "escondida"
        txt .= A_Index ") " vis " | " w "x" h " | min/max " mm " | " k " | " t "`n"
    }
    DetectHiddenWindows, Off
    MsgBox, 0, Diagnostico Wintouch, %txt%
return

TrayWintouch:
    Gosub, MostraWintouch
return
TrayCaixa:
    Gosub, MostraCaixa
return
TrayCaixaEsc:
    if (janEsc = "")
        return
    DetectHiddenWindows, On
    WinGet, st, Style, ahk_id %janEsc%
    if (st & 0x10000000)
        WinHide, ahk_id %janEsc%
    else {
        WinShow, ahk_id %janEsc%
        WinActivate, ahk_id %janEsc%
    }
    DetectHiddenWindows, Off
return
TrayImpressao:
    if (janImp = "")
        return
    DetectHiddenWindows, On
    WinGet, st, Style, ahk_id %janImp%
    if (st & 0x10000000)
        WinHide, ahk_id %janImp%
    else {
        WinShow, ahk_id %janImp%
        WinActivate, ahk_id %janImp%
    }
    DetectHiddenWindows, Off
return
Sair:
    ExitApp
return

; ---------- tirar o Wintouch da frente ----------
EscondeWintouch:
    ; o Wintouch nao e escondido: so minimizado (continua na barra de tarefas)
    WinGet, wl, List, ahk_exe wsir.frontoffice.exe
    Loop, %wl%
    {
        w := wl%A_Index%
        WinGetTitle, t, ahk_id %w%
        if (t != "")
            WinMinimize, ahk_id %w%
    }
return

; ---------- mostrar o Wintouch ----------
MostraWintouch:
    ; o Wintouch tem uma janela "de aplicacao" escondida: se ficou minimizado,
    ; e preciso restaurar por ela, senao so aparece o fundo e nao o teclado do codigo
    DetectHiddenWindows, On
    WinGet, hl, List, ahk_exe wsir.frontoffice.exe
    Loop, %hl%
    {
        h := hl%A_Index%
        WinGetClass, k, ahk_id %h%
        if (k = "TApplication" || InStr(k, "Application"))
            PostMessage, 0x112, 0xF120, 0, , ahk_id %h%   ; SC_RESTORE
    }
    DetectHiddenWindows, Off
    Sleep, 150
    ; voltar a mostrar as janelas que o script escondeu (pela ordem inversa)
    n := escondidas.Length()
    Loop, %n%
    {
        w := escondidas[n - A_Index + 1]
        WinShow, ahk_id %w%
    }
    escondidas := []
    ; restaurar se estiver minimizado e escolher a janela principal (a maior)
    WinGet, wl, List, ahk_exe wsir.frontoffice.exe
    principal := "", maior := 0
    Loop, %wl%
    {
        id := wl%A_Index%
        WinGetTitle, t, ahk_id %id%
        WinGet, ex, ExStyle, ahk_id %id%
        WinGetPos, , , w, h, ahk_id %id%
        if (t = "" || (ex & 0x80))
            continue
        WinGet, mm, MinMax, ahk_id %id%
        if (mm = -1)
            WinRestore, ahk_id %id%
        if (w * h > maior) {
            maior := w * h
            principal := id
        }
    }
    if (principal = "") {
        TrayTip, Caixa, O Wintouch nao esta aberto., 3
        return
    }
    WinActivate, ahk_id %principal%
    WinGet, wl, List, ahk_exe wsir.frontoffice.exe
    if (wl1 != "" && wl1 != principal)
        WinActivate, ahk_id %wl1%
    ; tirar o Chrome da frente: a caixa em kiosk nao deixa minimizar, por isso fica
    ; ESCONDIDA ate ao F11 (as janelas novas do Wintouch aparecem sempre a frente)
    WinGet, cl, List, ahk_exe chrome.exe
    Loop, %cl%
    {
        c := cl%A_Index%
        if (c = janEsc)
            continue
        WinHide, ahk_id %c%
        chromeEsc.Push(c)
    }
    ; no fim, ativar a janela do Wintouch que estiver POR CIMA (ex.: teclado do codigo),
    ; e nao a principal (senao a principal tapava o teclado)
    Sleep, 100
    WinGet, wl, List, ahk_exe wsir.frontoffice.exe
    if (wl1 != "")
        WinActivate, ahk_id %wl1%
return

; ---------- mostrar a caixa nova e esconder o Wintouch ----------
MostraCaixa:
    ; voltar a mostrar a caixa que o F12 escondeu
    n := chromeEsc.Length()
    Loop, %n%
    {
        c := chromeEsc[A_Index]
        WinShow, ahk_id %c%
    }
    chromeEsc := []
    id := WinExist("Cozinha do Ave ahk_exe chrome.exe")
    if (!id) {
        ; a caixa do ecra foi fechada: abrir outra vez em kiosk
        Run, explorer.exe "%lnkKiosk%"
        WinWait, Cozinha do Ave ahk_exe chrome.exe, , 20
        id := WinExist("Cozinha do Ave ahk_exe chrome.exe")
        if (!id)
            return
    }
    WinGet, mm, MinMax, ahk_id %id%
    if (mm = -1)
        WinRestore, ahk_id %id%
    ; o Wintouch NAO e minimizado (minimizado, o teclado do codigo deixava de aparecer):
    ; a caixa simplesmente fica por cima dele
    WinActivate, ahk_id %id%
return

; ao desligar o script, o Wintouch volta sempre a aparecer
AoSair:
    n := escondidas.Length()
    Loop, %n%
    {
        w := escondidas[A_Index]
        WinShow, ahk_id %w%
    }
    DetectHiddenWindows, On
    if (janImp != "")
        WinShow, ahk_id %janImp%
    if (janEsc != "")
        WinShow, ahk_id %janEsc%
    n := chromeEsc.Length()
    Loop, %n%
    {
        c := chromeEsc[A_Index]
        WinShow, ahk_id %c%
    }
ExitApp
