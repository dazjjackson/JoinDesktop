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
        const {NotificationInfo} = await import("./v2/notification/notificationinfo.js")
        this.controlNotifications.notifications = options.map(optionsSingle=>new NotificationInfo(optionsSingle,optionsSingle.device));
        await this.controlNotifications.render();
        if(hiddenCount > 0){
            const more = document.createElement("div");
            more.className = "popupmore";
            more.textContent = `+${hiddenCount} more`;
            more.title = "Open Join to see all notifications";
            more.onclick = () => ServerEventBus.post(new RequestFocusWindow());
            this.controlNotifications.notificationsElement.appendChild(more);
        }
        await Util.sleep(50);
        ServerEventBus.post(new RequestResize(this.controlNotifications.notificationsListSize));
    }
    async onRequestReplyMessage(request){
        ServerEventBus.post(request);
    }
    async onRequestNotificationClose(request){
        ServerEventBus.post(request);
    }
}