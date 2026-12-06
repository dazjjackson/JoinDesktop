const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

/** Argument added to the login item so the app knows it was started by the system, not by the user. */
export const HIDDEN_ARG = "--hidden";

/**
 * Starts the app at login using Electron's own APIs (Windows/macOS) or an XDG autostart entry (Linux).
 */
export class AutoLaunchManager{
    get executablePath(){
        // Portable builds run from a temp folder. The real exe path is in this variable.
        return process.env.PORTABLE_EXECUTABLE_FILE || process.env.APPIMAGE || process.execPath;
    }
    get isLinux(){
        return process.platform == "linux";
    }
    get linuxDesktopFile(){
        const configDir = process.env.XDG_CONFIG_HOME || path.join(os.homedir(),".config");
        return path.join(configDir,"autostart","join-desktop.desktop");
    }
    async isEnabled(){
        if(this.isLinux){
            return fs.existsSync(this.linuxDesktopFile);
        }
        const settings = app.getLoginItemSettings({path:this.executablePath,args:[HIDDEN_ARG]});
        return settings.openAtLogin;
    }
    async enable(){
        if(this.isLinux){
            const file = this.linuxDesktopFile;
            fs.mkdirSync(path.dirname(file),{recursive:true});
            fs.writeFileSync(file,[
                "[Desktop Entry]",
                "Type=Application",
                "Name=Join Desktop",
                `Exec="${this.executablePath}" ${HIDDEN_ARG}`,
                "X-GNOME-Autostart-enabled=true",
                ""
            ].join("\n"));
            return;
        }
        app.setLoginItemSettings({openAtLogin:true,path:this.executablePath,args:[HIDDEN_ARG]});
    }
    async disable(){
        if(this.isLinux){
            try{
                fs.unlinkSync(this.linuxDesktopFile);
            }catch{}
            return;
        }
        app.setLoginItemSettings({openAtLogin:false,path:this.executablePath,args:[HIDDEN_ARG]});
    }
}
