import { DialogSingleChoice,DialogInput, DialogProgress,DialogOk } from "./dialog.js";
import { Control } from "../control.js";
import { UtilDOM } from "../utildom.js";

export class ControlDialog extends Control {
    constructor({dialog}){
        super();
        this.dialog = dialog;
        // Each dialog gets its own result, so answering one never closes another.
        this.result = new Promise(resolve=>this.setResult = resolve);
    }
    waitForResult(timeout){
        if(!timeout) return this.result;

        return new Promise((resolve,reject)=>{
            const timer = setTimeout(()=>reject("Timed out"),timeout);
            this.result.then(result=>{
                clearTimeout(timer);
                resolve(result);
            });
        });
    }
    getDialogBackground(initIfNeeded){
        const backgroundId = "mycontroldialogsuperdimmedbackground";
        let background = document.body.querySelector(`#${backgroundId}`);
        if(background || !initIfNeeded) return background;
        
        background = document.createElement("div");
        background.id = backgroundId;
        background.style.position = "absolute";
        background.style["background-color"] = "rgba(0, 0, 0, 0.5)";
        background.style["z-index"] = "999999999999999";
        document.body.appendChild(background);

        return background;
    }
    async show(position = {x,y,isCenter},dimBackground = true){
        
        if(!position){
            const bodyBounds = UtilDOM.getElementBounds(document.body);
            position = {x:bodyBounds.right/2,y:bodyBounds.bottom/2,isCenter:true}
        }
        if(!position.x || !position.y){            
            try{
                const bounds = UtilDOM.getElementBounds(position);
                position = {x:bounds.left,y:bounds.top,isCenter:false};
            }catch{
                position = {isCenter:true};
            }
        }
        if(dimBackground){
            const background = this.getDialogBackground(true);
            const documentBounds = UtilDOM.getElementBounds(document.body);
            background.style.width = `${documentBounds.right}px`;
            background.style.height = `${documentBounds.bottom}px`;
            UtilDOM.show(background);
        }
        if(!this.rendered){
            this.rendered = await this.render();
            this.rendered.classList.add("dialog");
            UtilDOM.makeInvisible(this.rendered);
            if(position.isCenter){
                // Centered by CSS (see .dialogcentered). The old way put the dialog's left edge at the window's
                // center, measured it (squashed, since it only had the space to its right) and shifted it by
                // half that width, so it ended up off-center once it grew to its real size.
                this.rendered.classList.add("dialogcentered");
                document.body.appendChild(this.rendered);
            }else{
                this.rendered.style.left = `${position.x}px`;
                this.rendered.style.top = `${position.y}px`;
                document.body.appendChild(this.rendered);
                const dialogBounds = UtilDOM.getElementBounds(this.rendered);
                const bottomDocument = UtilDOM.getElementBounds(document.body).bottom;
                const bottomRendered = dialogBounds.bottom;
                if(bottomRendered > bottomDocument){
                    const finalPositionY = position.y - (bottomRendered - bottomDocument) - 8;
                    this.rendered.style.top = `${finalPositionY}px`;
                }
            }
        }
        UtilDOM.show(this.rendered);
        this.onShown();
    }
    async dispose(){
        await super.dispose()
        // Keep the background dimmed while another dialog is still open.
        if(document.body.querySelector(".dialog")) return;

        UtilDOM.hide(this.getDialogBackground(false));
    }
    //open
    onShown(){}
}
const showDialog = async ({args,dialogclass,controlclass}) => {
    args.dialog = new dialogclass(args);
    const control = new controlclass(args);
    if(!args.position){
        args.position = null;
    }
    control.show(args.position);
    return control;
}
const showDialogAndWait = async (showArgs = {args,dialogclass,controlclass,timeout}) => {
    if(!showArgs.timeout){
        if(showArgs.args && showArgs.args.timeout){
            showArgs.timeout = showArgs.args.timeout;
        }else{
            showArgs.timeout = 15000;
        }
    }
    const control = await showDialog(showArgs);
    try{
        console.log(`Showing dialog for ${showArgs.timeout / 1000} seconds`, showArgs.dialogclass.name);
        const result = await control.waitForResult(showArgs.timeout);
        return result
    }catch(error){
        console.log("Didn't get choice from dialog",error);
        return null;
    }finally{
        await control.dispose();
    }
}
export class ControlDialogSingleChoice extends ControlDialog {
    static getDialogArgs(args){
        return {args,dialogclass:DialogSingleChoice,controlclass:ControlDialogSingleChoice};
    }
    static async show(args = {position,choices,choiceToLabelFunc}){
        if(!args.choices || !args.choices.length || args.choices.length == 0) return;
        
        return showDialog(ControlDialogSingleChoice.getDialogArgs(args));        
    }
    static async showAndWait(args= {position,choices,choiceToLabelFunc}){       
        if(!args.choices || !args.choices.length || args.choices.length == 0) return;

        const result = (await showDialogAndWait(ControlDialogSingleChoice.getDialogArgs(args)));
        if(!result) return;
        
        return result.choice;
    }
    constructor(args = {dialog,choiceToLabelFunc}){
        super(args);
        this.choiceToLabelFunc = args.choiceToLabelFunc;
        if(!this.choiceToLabelFunc){
            this.choiceToLabelFunc = choice => choice ? choice.toString() : choice;
        }
    }
    getHtmlFile(){
        return "./v2/dialog/dialogsinglechoice.html";
    }
    getStyleFile(){
        return "./v2/dialog/dialogsinglechoice.css";
    }
    async renderSpecific({root}){
        this.dialogElement = root;

        this.dialogElement.innerHTML = "";
        for(const choice of this.dialog.choices){
            const choiceElement = document.createElement("div");
            choiceElement.classList.add("dialogchoice");
            choiceElement.innerHTML = this.choiceToLabelFunc(choice);
            choiceElement.onclick = () => this.setResult(new SingleChoiceChosen(choice));
            this.dialogElement.appendChild(choiceElement);
        }
    }
}
export class SingleChoiceChosen{
    constructor(choice){
        this.choice = choice;
    }
}


export class ControlDialogInput extends ControlDialog {
    static getDialogArgs(args){
        return {args,dialogclass:DialogInput,controlclass:ControlDialogInput};
    }
    static async show(args = {position,title,placeholder,initialText}){
        return showDialog(ControlDialogInput.getDialogArgs(args));        
    }
    static async showAndWait(args = {position,title,placeholder,initialText}){      
        const result = (await showDialogAndWait(ControlDialogInput.getDialogArgs(args)));
        if(!result) return;
        
        return result.text;
    }
    constructor(args = {dialog}){
        super(args);
    }
    getHtmlFile(){
        return "./v2/dialog/dialoginput.html";
    }
    getStyleFile(){
        return "./v2/dialog/dialoginput.css";
    }
    async renderSpecific({root}){
        this.dialogElement = root;

        this.titleElement = await this.$(".dialoginputtitle");
        this.labelElement = await this.$("label");
        this.textElement = await this.$("input");
        this.okElement = await this.$(".dialogbuttonok");
        this.cancelElement = await this.$(".dialogbuttoncancel");
        
        const initialText = this.dialog.initialText;
        
        this.textElement.value = initialText ? initialText : "";
        if(initialText){
            this.textElement.select();
        }
        this.titleElement.innerHTML = this.dialog.title;
        this.labelElement.innerHTML = this.dialog.placeholder;
        const submit = async () => {
            const text = this.textElement.value;
            this.setResult(new InputSubmitted(text));
        }
        UtilDOM.onEnterKey(this.textElement,async ()=> await submit())
        this.okElement.onclick = async ()=> await submit();
        this.cancelElement.onclick = () => this.setResult(new InputSubmitted(null));
    }
    onShown(){
        this.textElement.focus()
    }
}

export class ControlDialogDialogProgress extends ControlDialog {
    static getDialogArgs(args){
        return {args,dialogclass:DialogProgress,controlclass:ControlDialogDialogProgress};
    }
    static async show(args = {position,title,text}){
        return showDialog(ControlDialogDialogProgress.getDialogArgs(args));        
    }
    constructor(args = {dialog}){
        super(args);
    }
    getHtml(){
        return `
        <div class="dialogprogress">
            <div class="dialogprogresstitle"></div>
            <div class="dialogprogresstext"></div>
        </div>
        `
    }
    getStyle(){
        return `
        .dialogprogress{
            padding: 20px;
        }
        .dialogprogresstitle{
            font-weight: 600;
            font-size: 17px;
        }
        .dialogprogresstext{
            margin-top: 12px;
            margin-bottom: 4px;
            color: var(--theme-text-muted);
        }
        `
    }
    async renderSpecific({root}){
        this.dialogElement = root;

        this.titleElement = await this.$(".dialogprogresstitle");
        this.textElement = await this.$(".dialogprogresstext");

        this.titleElement.innerHTML = this.dialog.title;
        this.textElement.innerHTML = this.dialog.text;
    }
}
export class ControlDialogOk extends ControlDialog {
    static getDialogArgs(args){
        return {args,dialogclass:DialogOk,controlclass:ControlDialogOk};
    }
    static async show(args = {position,title,text,showCancel,buttons,buttonsDisplayFunc}){
        return showDialog(ControlDialogOk.getDialogArgs(args));        
    }
    static async showAndWait(args= {position,title,text,showCancel,buttons,buttonsDisplayFunc}){      
        let result = (await showDialogAndWait(ControlDialogOk.getDialogArgs(args)));
        if(!result) return;
        
        if(!Util.isString(result.button)){
            result = result.button;
        }
        return result;
    }
    static async showAndWaitOkCancel(args= {position,title,text}){  
        args.showCancel = true;    
        return await showDialogAndWait(ControlDialogOk.getDialogArgs(args));
    }
    constructor(args = {dialog}){
        super(args);
    }
    getHtml(){
        return `
        <div class="dialogok">
            <div class="dialogoktitle"></div>
            <div class="dialogoktext"></div>
            <div class="dialogbuttons"></div>
        </div>
        `
    }
    getStyle(){
        return `
        .dialogok{
            padding: 20px 20px 16px;
            min-width: 300px;
            box-sizing: border-box;
            display: flex;
            flex-direction:column;
        }
        .dialogoktitle{
            font-weight: 600;
            font-size: 17px;
        }
        .dialogoktext{
            margin-top: 12px;
            margin-bottom: 20px;
            max-height: 300px;
            overflow-y: auto;
            line-height: 1.45;
            color: var(--theme-text-muted);
        }
        `
    }
    async renderSpecific({root}){
        this.dialogElement = root;

        this.titleElement = await this.$(".dialogoktitle");
        this.textElement = await this.$(".dialogoktext");
        this.buttonsElement = await this.$(".dialogbuttons");
        const hasCustomButtons = this.dialog.buttons && this.dialog.buttons.length > 0;
        this.buttonsElement.innerHTML = "";
        if(!hasCustomButtons){
            this.buttonElement = await UtilDOM.createElement({type:"div",clazz:"button",content:"OK",parent:this.buttonsElement});
            this.buttonCancelElement = await UtilDOM.createElement({type:"div",classes:"button buttoncancel hidden",content:"Cancel",parent:this.buttonsElement});
            
            this.buttonElement.onclick = async () => {
                if(!UtilDOM.isEnabled(this.buttonElement)) return;

                this.setResult(new DialogButtonClicked("ok"));
            }
            this.buttonCancelElement.onclick = () => this.setResult(new DialogButtonClicked("cancel"));
            UtilDOM.showOrHide(this.buttonCancelElement,this.dialog.showCancel);
            this.enableDisableButton(true);
        }else{            
            let displayFunc = this.dialog.buttonsDisplayFunc;
            if(!displayFunc){
                displayFunc = item => item.toString();
            }
            this.dialog.buttons.forEach(async button=>{
                const newButton = await UtilDOM.createElement({type:"div",clazz:"button",content:displayFunc(button),parent:this.buttonsElement});
                newButton.onclick = () => this.setResult(new DialogButtonClicked(button));
            });
        }

        this.titleElement.innerHTML = this.dialog.title;
        this.textElement.innerHTML = this.dialog.text;
    }
    enableDisableButton(enable){
        UtilDOM.enableDisable(this.buttonElement,enable);
    }
}
export class DialogButtonClicked{
    constructor(button){
        this.button = button;
    }
    get isOk(){
        return this.button == "ok";
    }
    get isCancel(){
        return this.button == "cancel";
    }
}
export class InputSubmitted{
    constructor(text){
        this.text = text;
    }
}
