import { Util } from '../v2/util.js';
import { UtilServer } from './serverutil.js';
import { EventBus } from '../v2/eventbus.js';
const path = require('path')
const { nativeImage , Notification, BrowserWindow, screen  } = require('electron')
const notifier = require('node-notifier');
const stringHash = str => {
    var hash = 0, i, chr;
    for (i = 0; i < str.length; i++) {
      chr   = str.charCodeAt(i);
      hash  = ((hash << 5) - hash) + chr;
      hash |= 0; // Convert to 32bit integer
    }
    return hash;
  }
  const Store = require('./store.js');
  const storeNotifications = new Store({
      configName: 'notifications',
      defaults: []
  });
  const storeNotificationSettings = new Store({
      configName: 'notificationSettings',
      defaults: {}
  });
let debugging = false;
// Notifications are kept (read or unread) across restarts, newest first, up to this many.
const MAX_STORED_NOTIFICATIONS = 100;
// Declared up here because the WindowNotifications constructor already uses it.
class UnreadState{
    constructor(hasUnread){
        this.hasUnread = hasUnread;
    }
}
class WindowNotifications extends Array{	
	constructor(initial){
        if(Number.isInteger(initial)){
			super(initial);
			return;
		}
        super();
        EventBus.register(this);
        const options = (storeNotifications.getData() || [])
            .filter(option=>option)
            .sort((a,b)=>(b.timeCreated || 0) - (a.timeCreated || 0))
            .slice(0,MAX_STORED_NOTIFICATIONS);
        // Kept for the notifications tab (with their read state), but never shown as popups again after a restart.
        options.forEach(option=>{
            option.wasEverHidden = true;
            this.push(new WindowNotification(option));
        });
        this.persist();
    }
    /**
     * Always writes the current notifications to disk. Must never be skipped,
     * otherwise dismissals are lost and come back on the next start.
     */
    persist(){
        const excess = this.length - MAX_STORED_NOTIFICATIONS;
        if(excess > 0){
            const oldest = [...this].sort((a,b)=>(a.timeCreated || 0) - (b.timeCreated || 0)).slice(0,excess);
            Util.removeIf(this,windowNotification=>oldest.includes(windowNotification));
        }
        try{
            storeNotifications.setData(this.storedNotifications);
        }catch(error){
            console.log("Couldn't store notifications",error);
        }
        // Every change to the notifications or their read state ends up here, so the tray icon can't get out of sync.
        this.reportUnreadState();
    }
    reportUnreadState(){
        const hasUnread = this.some(windowNotification=>!windowNotification.options.read);
        EventBus.post(new UnreadState(hasUnread));
    }
    onRequestUnreadState(){
        this.reportUnreadState();
    }
    
    async createWindowIfNeeded(){
        if(this.window) return;

        this.isUserInteracting = false;
        let notificationWidth = 0;
        let notificationHeight = 0;
        if(debugging){
            notificationWidth = 900;
            notificationHeight = 900;
        }
        const args = {
            x:0, 
            y:0, 
            width: notificationWidth, 
            height: notificationHeight, 
            //resizable: false, 
            backgroundColor: '#00FFFFFF', 
            frame:false,
            alwaysOnTop: true,
            skipTaskbar: true,
            acceptFirstMouse: true,
            transparent: true,
            webPreferences: {
                contextIsolation: true,
                preload: path.join(__dirname, '../preload.js')
            }
        }
        // console.log("Creating window for notification",args)

        const request = EventBus.waitFor(RequestNotificationInfo,3000);
        this.window = new BrowserWindow(args)
        UtilServer.hardenWindow(this.window);
        // A plain alwaysOnTop window can end up behind other windows (e.g. maximized, fullscreen or other always-on-top ones).
        this.window.setAlwaysOnTop(true,"screen-saver");
        // this.window.showInactive();
        this.window.loadFile('index.html',{ query: { notificationpopup: true }});
        if(debugging){
            this.window.webContents.toggleDevTools();
        }
        this.window.on("close",()=>this.window = null);
        try{
            await request;
        }catch(error){
            console.log("Couldn't show notification window",error);
        }
    }
    findExistingNotification(notificationId){
        const index = this.findIndex(existing=>existing.options.id == notificationId);
        if(index < 0) return {index,windowNotification:null};

        const windowNotification = this[index];
        // console.log("Returning existing notification",index,windowNotification)
        return {index, windowNotification};
    }
    /**
     * 
     * @param {WindowNotification} windowNotification 
     */
    async addNotification(windowNotification){
        await this.createWindowIfNeeded();

        const {index} = this.findExistingNotification(windowNotification.options.id);

        if(index >= 0){
            this.splice(index,1);
        }
        this.push(windowNotification);
        await this.sendNotificationsToPage();
    }
    get storedNotifications(){
        return this.map(windowNotification=>{
            // Don't write the auth token to disk.
            const {authToken,...options} = windowNotification.options;
            return options;
        });
    }
    get notificationsToShow(){
        return this.filter(windowNotification=>{
            const willShow = !windowNotification.wasEverHidden && !windowNotification.hidden && (windowNotification.shouldShow || this.isUserInteracting)
            if(!willShow){
                windowNotification.wasEverHidden = true;
            }
            return willShow;
        });
    }
    async purgeNotifications(){
        // Only discarding is skipped while the user is interacting. Saving never is.
        if(!this.isUserInteracting){
            Util.removeIf(this,windowNotification=>windowNotification.canBeDiscarded);
        }
        this.persist();
    }
    async onRequestStoredNotifications(){
        await this.purgeNotifications()
        const options = this.storedNotifications;
        await EventBus.post(new StoredNotifications(options));
    }
    async onResultNotificationAction(request){
        await this.sendToPageEventBus(request)
    }
    async sendNotificationsToPage(){
        await this.purgeNotifications()
        const options = this.notificationsToShow.map(windowNotification=>windowNotification.options);
        const notificationInfos = new NotificationInfos(options);
        await this.sendToPageEventBus(notificationInfos);
        await EventBus.post(notificationInfos);
        await this.closeWindowIfNoNotifications();
    }
    async sendToPageEventBus(object){
        if(!this.window) return;

        await this.window.webContents.send('eventbus', {data:object,className:object.constructor.name});
    }
    async onRequestResize(request){
        if(!this.window) return;

        const width = request.width;
        const height = request.height;
        let display = screen.getPrimaryDisplay();
        const displayIdForNotificationsFromSettings = storeNotificationSettings.get(KEY_NOTIFICATION_DISPLAY);
        if(displayIdForNotificationsFromSettings){
            const allDisplays = screen.getAllDisplays();
            const found = allDisplays.find(display => display.id == displayIdForNotificationsFromSettings);
            if(found){
                display = found;
                console.log("Showing notification on selected display", display);
            }
        }
        const displayWidth = display.workArea.width;
        const displayHeight = display.workArea.height;
        const position = {x:displayWidth - width-16 + display.workArea.x,y:displayHeight - Math.min(height,displayHeight) + display.workArea.y}

        if(debugging) return;

        console.log("Chaging window by request",request,position);
        this.window.setPosition(position.x, position.y);
        this.window.setSize(width,height,true);
        this.window.setAlwaysOnTop(true,"screen-saver");
        this.window.moveTop();
        this.window.blur();
    }
    async onRequestNotificationAction({notificationButton,notification}){
        console.log("Received notification action",notificationButton/*,notification*/);
        const {index,windowNotification} = this.findExistingNotification(notification.id);
        // console.log(`Existing notifications for id ${notification.id}`,windowNotification)
        if(!windowNotification){
            EventBus.post(new ResultNotificationAction(false));
            // console.log("No notification with id",notification.id,this)
            return;
        }
        const {GCMNotificationBase} = require("../v2/gcm/gcmbase.js");
        if(GCMNotificationBase.notificationDismissAction.action == notificationButton.action){
            this.splice(index,1);
            await this.sendNotificationsToPage();
            // Report "not handled" so the main page does the dismissing for this exact notification: it finds the
            // device, tells it to dismiss just this notification's id and removes it from the database. Going through the
            // popup's callback instead only worked for notifications still held in memory and always used the first
            // notification of the GCM, so "dismiss everywhere" did nothing on the phone (or hit the wrong notification).
            EventBus.post(new ResultNotificationAction(false));
            return;
        }
        if(GCMNotificationBase.notificationCopyNumberAction.action == notificationButton.action){
            EventBus.post(new ResultNotificationAction(false));
            // will execute on page.
            return;
        }
        // Interacting with a notification counts as having read it.
        windowNotification.options.read = true;
        this.persist();
        windowNotification.callActionCallback(notificationButton);
        
        await this.sendNotificationsToPage();
        
        EventBus.post(new ResultNotificationAction(true));
    }
    async onGCMNotificationClear(gcm){
        const requestNotification = gcm.requestNotification;
        if(!requestNotification) return;

        // A single clear has a requestId, a "clear all" has a list of notificationIds.
        const ids = [requestNotification.requestId,...(requestNotification.notificationIds || [])].filter(id=>id);
        if(ids.length == 0) return;

        // console.log("Removing notifications with ids", ids);
        Util.removeIf(this,windowNotification=>ids.includes(windowNotification.options.id));

        await this.sendNotificationsToPage();
    }
    async onMouseLeave(){
        this.isUserInteracting = false;
        console.log("Mouse left");
        await Util.sleep(3000);
        if(this.isUserInteracting) return;
        this.forEach(windowNotification=>windowNotification.alwaysShow = false);

        await this.sendNotificationsToPage();
    }
    async onMouseEnter(){
        this.isUserInteracting = true;
        this.forEach(windowNotification=>windowNotification.alwaysShow = true);
        console.log("Mouse entered");
    }
    async closeWindowIfNoNotifications(){
        if(this.notificationsToShow.length > 0) return;

        console.log("No notifications. Closing window.");
        await this.closeWindow();
    }
    async closeWindow(){
        if(!this.window) return;
        
        this.window.close();
        // this.length = 0;
        this.window = null;
    }
    async onNotificationsCleared(){
        this.length = 0;
        this.persist();
        if(!this.window) return;

        console.log("Notifications cleared. Closing window.");
        await this.closeWindow();
    }
    async onRequestReplyMessage(request){
        const requestFromServer = new RequestReplyMessageFromServer();
        Object.assign(requestFromServer,request);
        // console.log("Received reply request in notification",request);
        await EventBus.post(requestFromServer);
    }
    async onRequestNotificationClose({notification}){
        const {windowNotification} = this.findExistingNotification(notification.id || notification.tag);
        if(!windowNotification) return;

        console.log("Hiding",windowNotification)
        // Closing a popup with the X marks it as read. It stays in the notifications tab until it's deleted.
        windowNotification.hidden = true;
        windowNotification.options.read = true;
        this.persist();
        await this.sendNotificationsToPage();
    }
    /** Marks notifications as read (or unread). No ids means all of them. */
    async onRequestMarkNotificationsRead({ids,read}){
        const value = read !== false;
        this.forEach(windowNotification=>{
            if(!ids || ids.includes(windowNotification.options.id)){
                windowNotification.options.read = value;
            }
        });
        this.persist();
        await this.sendNotificationsToPage();
    }
    async onRequestChangeNotificationDisplay(request){
        console.log("Changing notification display",request);
        storeNotificationSettings.set(KEY_NOTIFICATION_DISPLAY,request.displayId);
    }
}
const KEY_NOTIFICATION_DISPLAY = "KEY_NOTIFICATION_DISPLAY";
class RequestNotificationInfo{}
class RequestReplyMessageFromServer{}
class ResultNotificationAction{
    constructor(success){
        this.success = success;
    }
}
class WindowNotification{
    constructor(options){
        this.options = options;
        if(!this.options.id){
            const crypto = require("crypto");
            this.options.id = crypto.randomBytes(16).toString("hex");
        }
        this.timeCreated = options.timeCreated || new Date().getTime();
        this.timeoutTime = options.timeoutTime || (this.timeCreated + this.options.timeout);

        this.options.isStored = true;
        this.options.timeCreated = this.timeCreated;
        this.options.timeoutTime = this.timeoutTime;
    }
    set hidden(value){
        this.options.hidden = value;
    }    
    get hidden(){
        return this.options.hidden;
    }
    set wasEverHidden(value){
        this.options.wasEverHidden = value;
    }    
    get wasEverHidden(){
        return this.options.wasEverHidden;
    }
    get shouldShow(){
        if(this.alwaysShow) return true;
        if(this.options.hidden) return false;
        if(this.options.requireInteraction) return true;

        return !this.hasTimedOut;
    }
    get hasTimedOut(){        
        return new Date().getTime() > this.timeoutTime;
    }
    get canBeDiscarded(){
        if(this.options.requireInteraction) return false;

        return this.options.discardAfterTimeout && this.hasTimedOut;
    }
    get wasShown(){
        return this._wasShown ? true : false;
    }
    set wasShown(value){
        this._wasShown = value ? true : false;
    }
    async notify(callback){
        this.callback = callback;
        await windowNotifications.addNotification(this);
        this.wasShown = true;
        if(this.options.requireInteraction) return;
        
        const timeout = this.options.timeout;
        console.log("Timing out notification after",timeout)
        setTimeout(async ()=> await windowNotifications.sendNotificationsToPage(),timeout);
    }
    async callActionCallback(notificationButton){
        if(!this.callback) return;

        console.log("Performing action in window notification",notificationButton);
        notificationButton.button = notificationButton.text
        this.callback(null,notificationButton.action,notificationButton,notificationButton.action);
    }
}
const windowNotifications = new WindowNotifications();
class NotificationInfos{
    constructor(options){
        this.options = options;
    }
}
class RequestDimissNotification{
    constructor(id){
        this.id = id;
    }
}
class StoredNotifications{
    constructor(options){
        this.options = options;
    }
}
export class ServerNotification{
    // constructor(args){
    //     Object.assign(this,args);
    //     if(!this.title){
    //         this.title = "Join";
    //     }
    //     if(!this.body && this.text){
    //         this.body = this.text;
    //     }
    //     if(!this.message && this.body){
    //         this.message = this.body;
    //     }
    //     if(this.icon && this.icon.startsWith("data:image")){
    //         this.icon = nativeImage.createFromDataURL(this.icon);
    //     }
    //     if(this.actions && this.actions.map){
    //         this.originalActions = [...this.actions];
    //         this.actions = this.actions.map(action=>{
    //             return {type:"button",text:action.title};
    //         });
    //     }
    //     this.timeoutType = "never";
    // }
    // show(){        
    //     // console.log("Showing notification",this);
    //     const notification = new Notification(this)
    //     notification.show();
    //     return new Promise((resolve,reject)=>{
    //         notification.on("action",(event,index)=>{
    //             console.log("Notification action",event,index);
    //             const originalAction =  this.originalActions[index];
    //             resolve(originalAction.action);
    //         });
    //     });
    // }
    constructor(args){
        Object.assign(this,args);
    }
    async show(onClickCallback = null){  
        if(!this.title){
            this.title = "Join";
        }
        if(!this.body && this.text){
            this.body = this.text;
        }
        if(!this.message && this.body){
            this.message = this.body;
        }
        if(this.actions && this.actions.map){
            this.originalActions = [...this.actions];
            this.actions = this.actions.map(action=>action.title);
        }
        if(!this.timeout){
            this.timeout = 10000;
        }
        if(!this.group){
            this.group = this.id || this.tag;
        }
        if(!this.sender){
            this.sender = "com.joaomgcd.join"
        }
        // this.d = "long";
        // this.timeout = 100000;
        this.wait = true;
        //CHANGE TO MAKING BASE64 images AVAILABLE AS FILES
        // delete this.icon;
        // delete this.badge;
        delete this.appName;
        // this.appName = "Join"; 
        if(this.native){  
            if(this.icon){
                const fileName = this.id ? `${stringHash(this.id)}.png` : "tempfile.png";
                this.icon = await UtilServer.imageToFilePath(fileName,this.icon,this.authToken);
                this.deleteIcon = true;
            }else{
                this.icon = await UtilServer.getServerFilePath("../images/join.png");
            }
        }   
        return new Promise((resolve,reject)=>{
            const callback = (err, action, metadata,originalAction) => { 
                try{
                    if(action == "timeout" || action == "dismissed") {
                        console.log("Ignoring Notification action",action,metadata);  
                        reject(action);
                        return;
                    }
                    if(metadata){
                        const index = parseInt(metadata.activationValueIndex);
                        if(index >= 0){
                            action = this.originalActions[metadata.activationValueIndex].action;
                        }
                    }else if(action){
                        // console.log("Clicked notification original action",action,metadata);    
                        if(action == "activate"){
                            action = null;
                        }else{
                            if(this.originalActions){
                                action = this.originalActions.find(originalAction=>originalAction.title == metadata.button);                            
                            }
                            if(!action && this.originalActions){
                                //action = this.originalActions[0].action;
                            }else{
                                action = action.action;
                            }
                        }
                        if(!action){    
                            if(originalAction){
                                action = originalAction;
                            }else{
                                action = metadata.button;
                            }  
                        }
                            
                    }
                    if(!action && this.native){
                        reject("Invalid native action",action);
                        return;
                    }
                    console.log("Clicked notification",action);
                    resolve(action);
                    if(onClickCallback){
                        onClickCallback(action);
                    }
                        
                }finally{
                    if(this.deleteIcon){
                        UtilServer.deleteFile(this.icon);
                    }
                }
            };
            console.log("Showing notification with text",this.body);
            if(!this.native){
                const notificationWindow = new WindowNotification(this);
                notificationWindow.notify(callback)
            }else{
                this.timeout = this.timeout / 1000;
                console.log("Timing out after", this.timeout)
                notifier.notify(this,callback);
            }
            // const Growl = require('node-notifier/notifiers/growl');
            // new Growl().notify(this,callback);
            // resolve();
        })
    }
    static show(args){
        const notification = new ServerNotification(args);
        return notification.show();
    }
}
if(debugging){    
    ServerNotification.show({title:"Join Companion App",body:"Now running!", timeout: 999999999999});
    ServerNotification.show({title:"Join Companion App 2",body:"Now running 2!"});
}