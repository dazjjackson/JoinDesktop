const { safeStorage } = require('electron');
const Store = require('./store.js');
const REQUEST_TIMEOUT_MS = 8000;
const authStore = new Store({
    configName: 'auth',
    defaults: null
});
/**
 * auth.json holds a Google refresh token, so it's worth more than a setting. We encrypt it at rest with
 * Electron's safeStorage (tied to the OS login, e.g. DPAPI on Windows) when it's available, and fall back
 * to the old plain-JSON format where it isn't (e.g. Linux with no keyring unlocked).
 * A file from an older version (plain JSON) is read as-is and silently re-encrypted on the next write.
 *
 * Deliberately using the sync safeStorage methods (encryptString/decryptString), not the newer async
 * ones Electron now recommends: GoogleAuth.authData is read and written synchronously throughout this
 * file and server.js, often right before the app quits (sign-out, token revoked). Making it async would
 * risk losing a write that's still in flight, which matters far more here than a deprecation warning.
 * The sync methods aren't going away without a replacement; revisit if Electron ever removes them.
 */
const readAuthData = () => {
    const raw = authStore.getData();
    if(!raw || !raw.encrypted) return raw;

    if(!safeStorage.isEncryptionAvailable()){
        console.log("Can't decrypt stored auth data: OS encryption isn't available. Signing out.");
        return null;
    }
    try{
        const buffer = Buffer.from(raw.data,"base64");
        return JSON.parse(safeStorage.decryptString(buffer));
    }catch(error){
        console.log("Couldn't decrypt stored auth data",error);
        return null;
    }
};
const writeAuthData = value => {
    if(!value){
        authStore.setData(null);
        return;
    }
    if(!safeStorage.isEncryptionAvailable()){
        authStore.setData(value);
        return;
    }
    const encrypted = safeStorage.encryptString(JSON.stringify(value)).toString("base64");
    authStore.setData({encrypted:true,data:encrypted});
};
class AuthData{
    constructor(raw){
        if(raw == null) return;

        Object.assign(this,raw);
    }

    get isExpired(){
        if(!this.refresh_token) return true;
        if(!this.expires_on) return true;

        const now = new Date().getTime();
        const expired = now > this.expires_on;
        // console.log("Checking is expired time",now,this.expires_on,expired);
        return expired;
    }
}
class GoogleAuth{
    /**
     * 
     * @param {String} accessCode 
     * @returns {AuthData}
     */
    static async storeAuthData(accessCode){
        const options = {
            method:"POST",
            headers:{
                "Content-Type":"application/x-www-form-urlencoded"
            },
            body: `code=${encodeURIComponent(accessCode)}&client_id=596310809542-giumrib7hohfiftljqmj7eaio3kl21ek.apps.googleusercontent.com&client_secret=NTA9UbFpNhaIP74B_lpxGgvR&redirect_uri=${encodeURIComponent("http://127.0.0.1:9876")}&grant_type=authorization_code`
        }
        // console.log("Sending to google auth code", options);
        const result = await fetch("https://oauth2.googleapis.com/token",{...options,signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS)});
        const authDataRaw = await result.json();
        // console.log("Result from google auth code", authDataRaw);
        console.log("Stored Auth Data");
        GoogleAuth.authData = authDataRaw;
        return GoogleAuth.authData;
    }
    /** True if the user has signed in before, even if the access token needs refreshing. */
    static get hasRefreshToken(){
        return !!GoogleAuth.authData.refresh_token;
    }
    /**
     * Resolves to the access token, refreshing it if needed.
     * Resolves to null if there's no signed in user OR if the refresh failed (e.g. no network yet).
     * Use hasRefreshToken to tell the two apart. Never throws.
     */
    static get accessToken(){
        // console.log("Getting access token");

        const authData = GoogleAuth.authData;
        if(!authData.isExpired) return authData.access_token;

        const refresh_token = authData.refresh_token;
        if(!refresh_token) return null;

        console.log("Access token expired. Getting new one");
        if(!GoogleAuth.refreshing){
            GoogleAuth.refreshing = GoogleAuth.refresh(authData,refresh_token).finally(()=>GoogleAuth.refreshing = null);
        }
        return GoogleAuth.refreshing;
    }
    static async refresh(authData,refresh_token){
        try{
            const options = {
                method:"POST",
                headers:{
                    "Content-Type":"application/x-www-form-urlencoded"
                },
                body: `refresh_token=${encodeURIComponent(refresh_token)}&client_id=596310809542-giumrib7hohfiftljqmj7eaio3kl21ek.apps.googleusercontent.com&client_secret=NTA9UbFpNhaIP74B_lpxGgvR&grant_type=refresh_token`,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
            }
            // console.log("Sending to google auth refresh", options);
            const result = await fetch("https://oauth2.googleapis.com/token",options);
            const refreshResultObject = await result.json();
            if(!refreshResultObject || !refreshResultObject.access_token){
                console.log("Couldn't refresh access token",refreshResultObject);
                if(refreshResultObject && refreshResultObject.error == "invalid_grant"){
                    // Access was revoked. Treat as signed out so the user is asked to sign in again.
                    writeAuthData(null);
                }
                return null;
            }
            Object.assign(authData,refreshResultObject);
            // console.log("Result from google auth refresh", authData);
            GoogleAuth.authData = authData;
            return authData.access_token;
        }catch(error){
            console.log("Couldn't refresh access token (network not ready?)",error && error.message ? error.message : error);
            return null;
        }
    }
    /**
     * A plain-JSON auth.json from before encryption was added is otherwise only re-encrypted the next
     * time something writes it (sign-in, or the access token expiring - up to about an hour away).
     * Call this once at startup to do it immediately instead. Safe to call every launch: a no-op once
     * the file is already encrypted, there's nothing stored, or OS encryption isn't available yet.
     */
    static migrateToEncryptedStorageIfNeeded(){
        const raw = authStore.getData();
        if(!raw || raw.encrypted) return;
        if(!safeStorage.isEncryptionAvailable()) return;

        console.log("Migrating stored auth data to encrypted storage");
        writeAuthData(raw);
    }
    static get authData(){
        return new AuthData(readAuthData());
    }
    static set authData(value){
        const expires_in = value.expires_in;
        if(!expires_in) return;

        const now = new Date().getTime();

        value.expires_on = now + ((expires_in- 300)*1000)
        writeAuthData(value);
    }
}
exports.GoogleAuth = GoogleAuth;