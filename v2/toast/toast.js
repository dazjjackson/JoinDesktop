import { Control } from "../control.js";

const MAX_TOASTS = 4;
const DEFAULT_TIME = 2500;
const DEFAULT_ERROR_TIME = 6000;
const iconSuccess = `<svg class="toasticon" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm-1.4 14.4L6.6 12.4 8 11l2.6 2.6L16 8.2l1.4 1.4-6.8 6.8z"/></svg>`;
const iconError = `<svg class="toasticon" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>`;
const iconClose = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>`;

/**
 * Small messages stacked at the bottom of the window.
 * Success messages disappear by themselves. Errors stay longer. Hovering pauses the timer and any toast can be dismissed.
 */
export class Toast extends Control{
    constructor(){
        super();
    }
    getHtml(){
        return `<div class="toasts" aria-live="polite"></div>`;
    }
    getStyle(){
        return `
        .toasts{
            position: fixed;
            left: 50%;
            bottom: 16px;
            transform: translateX(-50%);
            z-index: 2147483647;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            width: max-content;
            max-width: calc(100vw - 32px);
            pointer-events: none;
            -webkit-app-region: no-drag;
        }
        .toast{
            pointer-events: auto;
            display: flex;
            align-items: center;
            gap: 10px;
            box-sizing: border-box;
            min-width: 240px;
            max-width: 420px;
            padding: 10px 8px 10px 14px;
            border-radius: var(--radius-md);
            box-shadow: var(--shadow-3);
            font-size: 14px;
            line-height: 1.35;
            cursor: default;
            /* Inverted surface: always contrasts with the theme, light or dark */
            background-color: color-mix(in srgb, var(--theme-text-color) 92%, var(--theme-background-color));
            color: var(--theme-background-color);
            opacity: 0;
            transform: translateY(12px);
            transition: opacity 0.2s ease, transform 0.2s ease;
        }
        .toast.visible{
            opacity: 1;
            transform: translateY(0);
        }
        .toast.error{
            background-color: var(--theme-danger);
            color: white;
        }
        .toast .toasticon{
            flex-shrink: 0;
            fill: var(--theme-success);
        }
        .toast.error .toasticon{
            fill: white;
        }
        .toast .toasttext{
            flex-grow: 1;
            min-width: 0;
            overflow-wrap: anywhere;
        }
        .toast .toastclose{
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            cursor: pointer;
            opacity: 0.7;
        }
        .toast .toastclose svg{
            fill: currentColor;
        }
        .toast .toastclose:hover{
            opacity: 1;
            background-color: rgba(127,127,127,0.25);
        }
        `
    }

    async renderSpecific({root}){
        this.toastsElement = root;
        return root;
    }
    async show({text,isError,time}){
        if(!this.toastsElement) return;

        const duration = time || (isError ? DEFAULT_ERROR_TIME : DEFAULT_TIME);
        const toast = document.createElement("div");
        toast.className = isError ? "toast error" : "toast";
        toast.setAttribute("role",isError ? "alert" : "status");
        toast.innerHTML = `${isError ? iconError : iconSuccess}<div class="toasttext"></div><div class="toastclose" role="button" aria-label="Dismiss">${iconClose}</div>`;
        // textContent, so messages containing "<" (like error details) can't break the page.
        toast.querySelector(".toasttext").textContent = text === undefined || text === null ? "" : `${text}`;

        // Keep the stack short: drop the oldest ones.
        const stacked = [...this.toastsElement.children].filter(existing=>!existing.closing);
        while(stacked.length >= MAX_TOASTS){
            const oldest = stacked.shift();
            // Dismiss through the normal path so the pending show() call resolves.
            if(oldest.dismiss){
                oldest.dismiss();
            }else{
                oldest.remove();
            }
        }
        this.toastsElement.appendChild(toast);
        // Next frame, so the transition runs.
        requestAnimationFrame(()=>toast.classList.add("visible"));

        await new Promise(resolve=>{
            let timer = null;
            const close = () => {
                if(toast.closing) return;

                toast.closing = true;
                clearTimeout(timer);
                toast.classList.remove("visible");
                setTimeout(()=>{
                    toast.remove();
                    resolve();
                },200);
            };
            const start = () => {
                clearTimeout(timer);
                timer = setTimeout(close,duration);
            };
            toast.dismiss = close;
            toast.addEventListener("mouseenter",()=>clearTimeout(timer));
            toast.addEventListener("mouseleave",start);
            toast.querySelector(".toastclose").onclick = close;
            start();
        });
    }
}

export class ShowToast{
    constructor(args={text,isError,time}/*same as toast*/){
        Object.assign(this,args);
    }
}
