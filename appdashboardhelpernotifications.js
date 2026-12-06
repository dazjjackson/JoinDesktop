import { AppHelperBase } from "./v2/apphelperbase.js";
import { AppDashboard, ServerEventBus } from "./appdashboard.js";
import { EventBus } from "./v2/eventbus.js";
import { UtilDOM } from "./v2/utildom.js";
import { NotificationInfo } from "./v2/notification/notificationinfo.js";

class RequestNotificationInfo{}
class RequestResize{
    constructor({width,height}){
        this.width = width;
        this.height = height;
    }
}
class RequestFocusWindow{}
const MAX_VISIBLE_NOTIFICATIONS = 4;
class MouseLeave{}
class MouseEnter{}
/** @type {AppDashboard} */
let app = null
export class AppDashboardNotifications extends AppHelperBase{
    constructor(appDashboard){
        super(appDashboard);
        app = appDashboard;
    }

    async load(){
        EventBus.register(this);            

        const {ControlNotificationClickHandler} = await import("./v2/gcm/notificationclickhandler/controlnotificationclickhandler.js")
        this.controlNotifications = new ControlNotificationClickHandler();
        this.controlNotifications.hideFAB = true;
        this.controlNotifications.hideToolbar = true;
        UtilDOM.setCssVariable("theme-background-color-panel","transparent");
        this.controlNotifications.backgroundColor = "transparent";
        await app.addElement(this.controlNotifications,app.rootElement)
        ServerEventBus.post(new RequestNotificationInfo());
        document.addEventListener("mouseleave", e=>ServerEventBus.post(new MouseLeave()))
        document.addEventListener("mouseenter", e=>ServerEventBus.post(new MouseEnter()))
    }
    async onThemeApplied(){
        UtilDOM.setCssVariable("theme-background-color-panel","transparent");
    }
    async onNotificationInfos(notificationInfos){
        if(!this.controlNotifications) return;

        if(!notificationInfos.options) return;

        // Oldest first, so the newest ones are the ones kept when there are too many to show.
        const allOptions = [...notificationInfos.options].sort((a,b)=>(a.timeCreated || 0) - (b.timeCreated || 0));

        // Don't let a burst of notifications fill the screen. Show the newest ones and say how many are hidden.
        const hiddenCount = Math.max(0,allOptions.length - MAX_VISIBLE_NOTIFICATIONS);
        const options = hiddenCount > 0 ? allOptions.slice(-MAX_VISIBLE_NOTIFICATIONS) : allOptions;
        for(const optionsSingle of options){
            optionsSingle.device = await app.getDevice(optionsSingle.senderId);            
            optionsSingle.canClose = true;
            if(optionsSingle.hideText){
                optionsSingle.text = "Hidden Text";
            }
        }
        console.log("Got notification infos",options);
        // Only notifications that weren't in the popup before are new, so a refresh of the same ones stays silent.
        this.playedSoundFor = this.playedSoundFor || new Set();
        let shouldPlaySound = false;
        for(const optionsSingle of allOptions){
            if(this.playedSoundFor.has(optionsSingle.id)) continue;

            this.playedSoundFor.add(optionsSingle.id);
            if(optionsSingle.playSound) shouldPlaySound = true;
        }
        if(shouldPlaySound){
            this.playNotificationSound();
        }
        const {NotificationInfo} = await import("./v2/notification/notificationinfo.js")
        this.controlNotifications.notifications = options.map(optionsSingle=>new NotificationInfo(optionsSingle,optionsSingle.device));
        await this.controlNotifications.render();
        if(allOptions.length > 1 || hiddenCount > 0){
            const footer = document.createElement("div");
            footer.className = "popupfooter";
            if(allOptions.length > 1){
                const dismissAll = document.createElement("div");
                dismissAll.className = "popupmore";
                dismissAll.textContent = "Dismiss all";
                dismissAll.title = "Dismiss all notifications everywhere";
                dismissAll.onclick = () => this.dismissAll(allOptions);
                footer.appendChild(dismissAll);
            }
            if(hiddenCount > 0){
                const more = document.createElement("div");
                more.className = "popupmore";
                more.textContent = `+${hiddenCount} more`;
                more.title = "Open Join to see all notifications";
                more.onclick = () => ServerEventBus.post(new RequestFocusWindow());
                footer.appendChild(more);
            }
            this.controlNotifications.notificationsElement.appendChild(footer);
        }
        await Util.sleep(50);
        ServerEventBus.post(new RequestResize(this.controlNotifications.notificationsListSize));
    }
    /** A short two-note chime made with the Web Audio API, so no sound file is needed. */
    playNotificationSound(){
        try{
            const context = new AudioContext();
            const start = context.currentTime;
            [[880,0],[1318.5,0.12]].forEach(([frequency,offset])=>{
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.type = "sine";
                oscillator.frequency.value = frequency;
                gain.gain.setValueAtTime(0,start + offset);
                gain.gain.linearRampToValueAtTime(0.2,start + offset + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001,start + offset + 0.35);
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.start(start + offset);
                oscillator.stop(start + offset + 0.4);
            });
            setTimeout(()=>context.close(),1000);
        }catch(error){
            console.log("Couldn't play notification sound",error);
        }
    }
    /**
     * Dismisses every notification in the popup, one by one through the same path as each notification's own
     * "Dismiss everywhere" button, so each is removed here and on the device it came from.
     */
    async dismissAll(allOptions){
        const {RequestNotificationAction} = await import("./v2/notification/controlnotification.js");
        const dismissAction = {...GCMNotificationBase.notificationDismissAction};
        dismissAction.actionId = dismissAction.action;
        dismissAction.text = dismissAction.title;
        for(const options of [...allOptions]){
            const notification = new NotificationInfo(options,options.device);
            await EventBus.post(new RequestNotificationAction(dismissAction,notification));
        }
    }
    async onRequestReplyMessage(request){
        ServerEventBus.post(request);
    }
    async onRequestNotificationClose(request){
        ServerEventBus.post(request);
    }
}