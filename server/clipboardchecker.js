const { clipboard } = require('electron')

// Note: in current Electron versions clipboard.readText()/writeText() return Promises.
class ClipboardChecker{
    constructor(pollingTime,callback){
        this.pollingTime = pollingTime;
        this.callback = callback;
        this.lastText = null;
        this.initialized = this.get().then(text=>{
            // Don't overwrite a value set while we were reading (e.g. text pushed from another device).
            if(this.lastText === null) this.lastText = text;
        });
    }
    start(){
        if(this.interval) return;

        console.log("Start monitoring clipboard",this.pollingTime);
        this.interval = setInterval(async ()=>{
            if(!this.callback || this.checking) return;

            this.checking = true;
            try{
                await this.initialized;
                const text = await this.get();
                if(text == this.lastText) return;

                // console.log("Clipboard changed to ",text);
                this.lastText = text;
                this.callback(text);
            }catch(error){
                console.log("Couldn't check clipboard",error);
            }finally{
                this.checking = false;
            }
        },this.pollingTime);
    }
    stop(){
        if(!this.interval) return;

        console.log("Stop monitoring clipboard");
        clearInterval(this.interval);
        this.interval = null;
    }
    async setClipboardText(text){
        if(!text) return;

        this.lastText = text;
        await clipboard.writeText(text);
        console.log("Set clipboard",text);
    }
    async get(){
        try{
            return await clipboard.readText();
        }catch(error){
            console.log("Couldn't read clipboard",error);
            return "";
        }
    }
}
exports.ClipboardChecker = ClipboardChecker;
