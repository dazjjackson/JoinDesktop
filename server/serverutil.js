import { Util } from '../v2/util.js';

const electron = require('electron');
const { nativeImage} = electron;
const fs = require('fs');
const path = require('path');
const os = require('os');

const isPrivateIPv4 = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const isVirtualAdapter = name => /virtual|vethernet|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|loopback|bluetooth/i.test(name);
/**
 * Finds the private IPv4 address of this machine on the local network.
 * Evaluated on every call (not cached) because at login the network may not be up yet, and addresses change.
 */
const getLocalIp = () => {
    const candidates = [];
    const interfaces = os.networkInterfaces();
    for(const name of Object.keys(interfaces)){
        for(const info of interfaces[name] || []){
            const isV4 = info.family === "IPv4" || info.family === 4;
            if(!isV4 || info.internal || !isPrivateIPv4(info.address)) continue;

            candidates.push({name,address:info.address,virtual:isVirtualAdapter(name)});
        }
    }
    candidates.sort((a,b)=>Number(a.virtual) - Number(b.virtual));
    return candidates.length > 0 ? candidates[0].address : null;
};
export class UtilServer{
    static async imageToFilePath(id,imageString,authToken){
        if(!imageString) return imageString;

        const dataUrl = Util.isBase64ImageUrl(imageString) ? imageString : await UtilServer.getImageAsBase64(imageString,authToken);
        const image = nativeImage.createFromDataURL(dataUrl);
        const userDataPath = electron.app.getPath('userData');
        const dir = path.join(userDataPath, `/tempimages/`);
        if (!fs.existsSync(dir)){
            console.log("Creating temp images dir",dir);
            fs.mkdirSync(dir,{recursive:true});
        }
        const fileToWrite = path.join(dir, `${id}.png`);
        console.log("Writing image to",fileToWrite,image);
        fs.writeFileSync(fileToWrite, await image.toPNG());
        return fileToWrite;
    }
    static async deleteFile(path){
        if(!path) return;

        try{
            fs.unlinkSync(path);
            console.log("Deleted file",path);
        }catch{}
    }
    static async getImageAsBase64(url,authToken) {   
        const headers = {};
        if(authToken){
            headers['Authorization'] ='Bearer ' + authToken;
        }
        const options = {
            headers
        }
        const result = await fetch(url,options);
        const arrayBuffer = await result.arrayBuffer();
        const base64Image = Util.arrayBufferToBase64(arrayBuffer);
        return Util.getBase64ImageUrl(base64Image);
    }
    static async getServerFilePath(relativePath){
        const result =  path.join(__dirname, relativePath);
        // console.log("Getting file path", result)
        return result;
    }
    static async getUserDataFilePath(relativePath){        
        const userDataPath = electron.app.getPath('userData');
        const result =  path.join(userDataPath, relativePath);
        return result;
    }

    static async downloadFile(url,relativeLocalPath){
        const { Readable } = require('stream');
        const { pipeline } = require('stream/promises');

        const response = await fetch(url)
        if (!response.ok) throw new Error(`unexpected response ${response.statusText}`)

        const dest = await UtilServer.getUserDataFilePath(relativeLocalPath);
        const file = fs.createWriteStream(dest);
        await pipeline(Readable.fromWeb(response.body), file)
        return file;
    }

    static async urlExists(url){
        try{
            return (await fetch(url,{method:"HEAD"})).ok;
        }catch{
            return false;
        }
    }
    /**
     * Applies security defaults shared by every window we create (the main window and the notification
     * popup): any window.open()/target=_blank is sent to the system browser instead of becoming a new
     * in-app Electron window, and the window itself can never be navigated away from our own index.html.
     * Neither should ever trigger in normal use (nothing in the app navigates the window itself), this is
     * just a safety net in case something unexpected ever tries to.
     */
    static hardenWindow(window){
        const { shell } = require('electron');

        window.webContents.setWindowOpenHandler(({url})=>{
            shell.openExternal(url);
            return {action:"deny"};
        });
        window.webContents.on("will-navigate",(event,url)=>{
            if(url.startsWith("file://")) return;

            console.log("Blocked in-window navigation to",url);
            event.preventDefault();
            shell.openExternal(url);
        });
    }
    static openUrlOrFile(urlOrFile,needsFilePrefix){
        const { shell } = require('electron')
        if(urlOrFile.path){
            urlOrFile = urlOrFile.path;
        }
        if(needsFilePrefix){
            urlOrFile = `file://${urlOrFile}`
        }
        if(!urlOrFile.includes("://")){
            urlOrFile = `https://${urlOrFile}`;
        }
        console.log("Opening url or file",urlOrFile)
        shell.openExternal(urlOrFile);
    }
    static get myIp(){
        return Promise.resolve(getLocalIp());
    }
}
