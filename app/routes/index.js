"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dayjs_1 = __importDefault(require("../utils/dayjs"));
const http_status_codes_1 = require("http-status-codes");
let shell = require("shelljs");
var crypto = require('crypto');
var fs = require('fs');
const { execFile } = require('child_process');
const moph_refer_1 = require("../middleware/moph-refer");
const utils_1 = require("../utils/utils");
const jwt_1 = require("../plugins/jwt");
const jwt = new jwt_1.Jwt();
const hisProvider = process.env.HIS_PROVIDER.toLowerCase();
const resultText = './sent_result.txt';
const router = (fastify, {}, next) => {
    var startServer = fastify.startServerTime;
    fastify.get('/', async (req, reply) => {
        const runtimeEnv = await (0, utils_1.detectRuntimeEnvironment)();
        let returnData = {
            status: 200, statusCode: 200, ok: true,
            date: (0, dayjs_1.default)().format('YYYY-MM-DD HH:mm:ss'),
            apiName: global.appDetail.name,
            version: global.appDetail.version,
            subVersion: global.appDetail.subVersion,
            runtime: runtimeEnv,
            nodeVersion: process.version,
            apiStartTime: global.apiStartTime
        };
        const decodedToken = await decodeToken(req);
        if (decodedToken && decodedToken.uid) {
            const os = await (0, utils_1.osDetail)();
            returnData = {
                ...returnData,
                os_platform: os?.os || os?.platform,
                os_version: (os?.release ? (os.release + ' ') : '') + os.version,
                ip: os?.ip,
                freeMemory: os?.freeMemory
            };
        }
        reply.send(returnData);
    });
    fastify.post('/', { preHandler: [fastify.authenticate] }, async (req, reply) => {
        let res = {
            statusCode: 200,
            date: (0, dayjs_1.default)().format('YYYY-MM-DD HH:mm:ss'),
            apiName: global.appDetail.name,
            version: global.appDetail.version,
            subVersion: global.appDetail.subVersion,
            hospcode: process.env.HOSPCODE,
            his: process.env.HIS_PROVIDER
        };
        reply.send(res);
    });
    fastify.get('/create-token/:source/:key/:code', {
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } }
    }, async (req, reply) => {
        const code = req.params.code || '';
        const validCode = await (0, moph_refer_1.checkSignInCode)(code);
        if (!validCode) {
            reply.send({ ok: false, message: `invalid or expired code.` });
            return;
        }
        const source = req.params.source || '';
        const key = req.params.key || '';
        if (isValidRequestKey(key)) {
            const token = fastify.jwt.sign({
                uid: 0,
                api: 'his-connect', source
            }, { expiresIn: '4h' });
            reply.send({ statusCode: 200, token, key });
        }
        else {
            reply.status(http_status_codes_1.StatusCodes.UNAUTHORIZED).send({ ok: false, message: (0, http_status_codes_1.getReasonPhrase)(http_status_codes_1.StatusCodes.UNAUTHORIZED) });
        }
    });
    fastify.get('/get-token/:key/:code', {
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } }
    }, async (req, reply) => {
        const source = '';
        const key = req.params.key;
        const code = req.params.code || '';
        const validCode = await (0, moph_refer_1.checkSignInCode)(code);
        if (!validCode) {
            reply.send({ ok: false, message: `invalid or expired code.` });
            return;
        }
        if (isValidRequestKey(key)) {
            const now = (0, dayjs_1.default)().locale('th').format('YYYYMMDDTHHmmss');
            const appkey = crypto.createHash('sha256').update(now + process.env.REQUEST_KEY).digest('hex');
            var skey = crypto.createHash('md5').update(now + key).digest('hex');
            const token = fastify.jwt.sign({
                uid: 0,
                api: 'his-connect', source
            }, { expiresIn: '4h' });
            reply.send({
                statusCode: 200,
                token,
                key: now + appkey,
                secret_key: skey.substr(1, 10)
            });
        }
        else {
            reply.status(http_status_codes_1.StatusCodes.UNAUTHORIZED).send({ ok: false, message: (0, http_status_codes_1.getReasonPhrase)(http_status_codes_1.StatusCodes.UNAUTHORIZED) });
        }
    });
    fastify.get('/sign-token/:requestKey/:code', {
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } }
    }, async (req, reply) => {
        const code = req.params.code || '';
        const validCode = await (0, moph_refer_1.checkSignInCode)(code);
        if (!validCode) {
            reply.send({ ok: false, message: `invalid or expired code.` });
            return;
        }
        const requestKey = req.params.requestKey || '??';
        if (isValidRequestKey(requestKey)) {
            const token = fastify.jwt.sign({
                api: 'his-connect'
            }, { expiresIn: '3h' });
            reply.status(http_status_codes_1.StatusCodes.OK).send({ statusCode: http_status_codes_1.StatusCodes.OK, token: token });
        }
        else {
            reply.status(http_status_codes_1.StatusCodes.UNAUTHORIZED).send({ statusCode: http_status_codes_1.StatusCodes.UNAUTHORIZED, message: (0, http_status_codes_1.getReasonPhrase)(http_status_codes_1.StatusCodes.UNAUTHORIZED) });
        }
    });
    fastify.get('/env', { preHandler: [fastify.authenticate] }, async (req, reply) => {
        reply.status(http_status_codes_1.StatusCodes.OK).send({
            statusCode: http_status_codes_1.StatusCodes.OK,
            env: {
                hospcode: process.env.HOSPCODE,
                apiPort: process.env.PORT,
                startTool: process.env.START_TOOL,
                pm2Name: process.env.PM2_NAME,
                his: {
                    provider: process.env.HIS_PROVIDER,
                    datacenter: +process.env.HIS_DATACENTER_ENABLE == 1,
                    minute: +process.env.HIS_DATACENTER_SEND_EVERY_MINUTE,
                    hour: +process.env.HIS_DATACENTER_SEND_EVERY_HOUR,
                },
                is: {
                    isDbName: process.env.IS_DB_NAME,
                    autoSend: +process.env.IS_AUTO_SEND == 1,
                    minute: +process.env.IS_AUTO_SEND_EVERY_MINUTE,
                    hour: +process.env.IS_AUTO_SEND_EVERY_HOUR,
                },
                nrefer: {
                    autoSend: +process.env.NREFER_AUTO_SEND == 1,
                    minute: +process.env.NREFER_AUTO_SEND_EVERY_MINUTE || 50,
                    hour: 0,
                },
                notifyChanel: process.env.NOTIFY_CHANNEL,
            }
        });
    });
    fastify.post('/get-config/:requestKey', { preHandler: [fastify.authenticate] }, async (req, reply) => {
        const requestKey = req.params.requestKey || '??';
        const status = req.body.status || 0;
        const province = req.body.province || 0;
        if (isValidRequestKey(requestKey)
            && isValidRequestKey(req.body.requestKey)
            && ((+status === 15 && +province === 0)
                || ((+status === 25 || +status === 35) && +province === 1))) {
            try {
                const config = await readSafeConfig();
                reply.status(http_status_codes_1.StatusCodes.OK).send({ statusCode: http_status_codes_1.StatusCodes.OK, config });
            }
            catch (error) {
                console.error('get-config error:', error.message);
                reply.status(http_status_codes_1.StatusCodes.INTERNAL_SERVER_ERROR).send({ statusCode: http_status_codes_1.StatusCodes.INTERNAL_SERVER_ERROR, message: 'Unable to read config' });
            }
        }
        else {
            reply.status(http_status_codes_1.StatusCodes.UNAUTHORIZED).send({ statusCode: http_status_codes_1.StatusCodes.UNAUTHORIZED, message: (0, http_status_codes_1.getReasonPhrase)(http_status_codes_1.StatusCodes.UNAUTHORIZED) });
        }
    });
    fastify.post('/save-config/:requestKey', { preHandler: [fastify.authenticate] }, async (req, reply) => {
        const requestKey = req.params.requestKey || '??';
        const province = req.body.province || 0;
        const userInfo = req.body.userInfo;
        if (userInfo && isValidRequestKey(req.body.requestKey) && isValidRequestKey(requestKey)
            && ((+userInfo.status === 15 && +province === 0)
                || ((+userInfo.status === 25 || +userInfo.status === 35) && +province === 1))) {
            const body = sanitizeConfigBody(req.body);
            if (!body) {
                reply.status(http_status_codes_1.StatusCodes.BAD_REQUEST).send({ statusCode: http_status_codes_1.StatusCodes.BAD_REQUEST, message: 'Invalid config value' });
                return;
            }
            const configFileName = 'config';
            const configFileNameBak = configFileName + '_' +
                (0, dayjs_1.default)().locale('th').format('YYYYMMDD_HHmmss') + '.bak';
            const resultRename = await renameFile(configFileName, configFileNameBak);
            console.log('====> resultRename', resultRename, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
            const resultSaveConfig = await saveConfig(req.raw['ip'], body, userInfo, configFileName, configFileNameBak);
            console.log('====> resultSaveConfig', resultSaveConfig, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
            if (+body.api.AUTO_RESTART === 1 && body.api.START_TOOL === 'pm2') {
                reloadPM2(body.api)
                    .then(resultRestartPm2 => {
                    console.log('====> resultRestartPM2', resultRestartPm2, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
                    reply.status(http_status_codes_1.StatusCodes.OK).send({ statusCode: http_status_codes_1.StatusCodes.OK, message: resultRestartPm2 });
                })
                    .catch(err => {
                    console.log('====> resultRestartPM2', err, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
                    reply.status(http_status_codes_1.StatusCodes.OK).send({ statusCode: http_status_codes_1.StatusCodes.OK, message: err });
                });
            }
            else {
                reply.status(http_status_codes_1.StatusCodes.OK).send({ statusCode: http_status_codes_1.StatusCodes.OK });
            }
        }
        else {
            reply.status(http_status_codes_1.StatusCodes.OK).send({ statusCode: http_status_codes_1.StatusCodes.UNAUTHORIZED, message: (0, http_status_codes_1.getReasonPhrase)(http_status_codes_1.StatusCodes.UNAUTHORIZED) });
        }
    });
    fastify.get('/status', { preHandler: [fastify.authenticate] }, async (req, reply) => {
        var ua = req.headers['user-agent'];
        let browserDevice = 'desktop';
        let mobileType = null;
        let mobileName = null;
        if (/mobile/i.test(ua)) {
            browserDevice = 'mobile';
        }
        if (/ipad/i.test(ua)) {
            browserDevice = 'tablet';
            mobileName = 'iPad';
        }
        else if (/iphone/i.test(ua)) {
            mobileName = 'iPhone';
        }
        else if (/SAMSUNG SM-A9000/i.test(ua)) {
            mobileName = 'Samsung Galaxy A5';
        }
        else if (/SAMSUNG SM-G9301/i.test(ua)) {
            mobileName = 'Samsung Galaxy A7';
        }
        else if (/SAMSUNG SM-A9000/i.test(ua)) {
            mobileName = 'Samsung Galaxy A9';
        }
        else if (/SAMSUNG SM-N900V/i.test(ua)) {
            mobileName = 'Samsung Galaxy Note 3';
        }
        else if (/android/i.test(ua)) {
            mobileName = 'Android';
        }
        var ip = (req.headers['x-forwarded-for'] ||
            req.raw.connection.remoteAddress ||
            req.raw.socket.remoteAddress) + '';
        var remoteAddr = req.raw.connection.remoteAddress;
        if (ip.search(/[:]/g) !== -1 && ip.search(/[.]/g) !== -1) {
            let addr = remoteAddr.split(':');
            ip = addr[3];
        }
        var socketAddr = req.raw.socket.remoteAddress;
        if (socketAddr.search(/[:]/g) !== -1 && socketAddr.search(/[.]/g) !== -1) {
            let addr = socketAddr.split(':');
            socketAddr = addr[3];
        }
        var jlist = await shell.exec('pm2 jlist');
        jlist = jlist ? JSON.parse(jlist) : [];
        var pm2Pid = [];
        jlist.forEach((element, index) => {
            if (element.name === (process.env.PM2_NAME || process.env.name)) {
                pm2Pid.push({
                    id: element.pm2_env.pm_id,
                    pid: element.pid,
                    status: element.pm2_env.status
                });
            }
        });
        reply.send({
            statusCode: 200,
            date_response: (0, dayjs_1.default)().locale('th').format('YYYY-MM-DD HH:mm:ss'),
            serviceName: 'HIS Connection API',
            startServer: startServer,
            hospcode: process.env.HOSPCODE,
            hisProvider,
            dbType: process.env.HIS_DB_CLIENT,
            process: {
                nodejs: process.version || 'undefined',
                platform: process.platform + ' ' + process.arch,
                pm2_version: process.env._pm2_version,
                pm2_instance: process.env.PM2_INSTANCE || process.env.instances,
                pm2_name: process.env.PM2_NAME || process.env.name,
                pm2_pid_list: pm2Pid,
                pm2_pid_current: process.pid
            },
            client: {
                userAgent: req.headers['user-agent'],
                clientIp: ip,
                socketremoteAddress: socketAddr,
                device: browserDevice,
                mobileType: mobileType,
                mobileName: mobileName,
            }
        });
    });
    fastify.get('/autosent-result', { preHandler: [fastify.authenticate] }, async (req, reply) => {
        try {
            var contents = await fs.promises.readFile(resultText);
            reply.status(http_status_codes_1.StatusCodes.OK).send({
                statusCode: http_status_codes_1.StatusCodes.OK,
                is_set: process.env.NREFER_AUTO_SEND,
                time: process.env.NREFER_CRON_SEND,
                message: contents.toString()
            });
        }
        catch (error) {
            console.error('autosent-result error:', error.message);
            reply.status(http_status_codes_1.StatusCodes.NO_CONTENT).send({
                statusCode: http_status_codes_1.StatusCodes.NO_CONTENT,
                message: 'Result not available'
            });
        }
    });
    const CONFIG_SECTIONS = ['hosp', 'api', 'db_his', 'db_refer', 'db_is', 'nrefer', 'notify', 'jwt'];
    const CONFIG_KEY_PATTERN = /^[A-Za-z0-9_]{1,64}$/;
    const CONFIG_UNSAFE_VALUE_PATTERN = /[\r\n[\]]/;
    const SENSITIVE_CONFIG_KEY_PATTERN = /PASSWORD|SECRET|APIKEY|API_KEY|_KEY$|TOKEN/i;
    function sanitizeConfigBody(rawBody) {
        const sanitized = {};
        for (const section of CONFIG_SECTIONS) {
            const raw = rawBody?.[section];
            if (raw === undefined || raw === null) {
                sanitized[section] = {};
                continue;
            }
            if (typeof raw !== 'object' || Array.isArray(raw)) {
                return null;
            }
            const cleanSection = {};
            for (const key of Object.keys(raw)) {
                const value = raw[key];
                if (!CONFIG_KEY_PATTERN.test(key)
                    || (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
                    || CONFIG_UNSAFE_VALUE_PATTERN.test(String(value))) {
                    return null;
                }
                cleanSection[key] = String(value);
            }
            sanitized[section] = cleanSection;
        }
        return sanitized;
    }
    async function readSafeConfig() {
        const raw = await fs.promises.readFile('config', 'utf-8');
        const result = {};
        for (const line of raw.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('[')) {
                continue;
            }
            const idx = trimmed.indexOf('=');
            if (idx === -1) {
                continue;
            }
            const key = trimmed.slice(0, idx).trim();
            const value = trimmed.slice(idx + 1).trim();
            result[key] = SENSITIVE_CONFIG_KEY_PATTERN.test(key) ? '••••••' : value;
        }
        return result;
    }
    async function saveConfig(ip, body, userInfo, configFileName, configFileNameBak) {
        return new Promise(async (resolve, reject) => {
            let content = "// FIle: " + configFileName + "\r\n";
            content += "// Date: " + (0, dayjs_1.default)().locale('th').format('YYYY-MM-DD HH:mm:ss') + "\r\n";
            content += "// ผู้แก้ไข " + userInfo.fullname + ' ' +
                userInfo.position + userInfo.position_level + "\r\n";
            content += "// IP: " + ip + "\r\n";
            content += "\r\n[Hospital]\r\n";
            content += "// level hospital, province, region\r\n";
            for (var property_hosp in body.hosp) {
                content += property_hosp + '=' + body.hosp[property_hosp] + "\r\n";
            }
            content += "\r\n[API]\r\n";
            content += "// กำหนด port สำหรับเรียกใช้ API\r\n";
            for (var property_api in body.api) {
                content += property_api + '=' + body.api[property_api] + "\r\n";
            }
            content += "\r\n[DB]\r\n";
            content += "// ส่วนการเชื่อมโยงกับ HIS\r\n";
            content += "// valid db client type: mysql, pg, mssql\r\n";
            content += "// valid HIS provider name: ezhosp, hosxpv3, hosxpv4, infod, ssb, hospitalos, kpstat, md\r\n";
            content += "//      hospitalos, kpstat, md, mkhospital, thiades, nemo, other\r\n";
            for (var property_db_his in body.db_his) {
                content += property_db_his + '=' + body.db_his[property_db_his] + "\r\n";
            }
            content += "\r\n// ส่วนการเชื่อมโยงกับ local refer db\r\n";
            content += "// refer provider: his, thai_refer, refer_link, irefer, erefer\r\n";
            for (var property_db_refer in body.db_refer) {
                content += property_db_refer + '=' + body.db_refer[property_db_refer] + "\r\n";
            }
            content += "\r\n// ส่วนการเชื่อมโยงกับ local ISDB db\r\n";
            for (var property_db_is in body.db_is) {
                content += property_db_is + '=' + body.db_is[property_db_is] + "\r\n";
            }
            content += "\r\n[nRefer]\r\n";
            content += "// สำหรับการรับข้อความจาก nRefer แบบ Auto\r\n";
            content += "// กรุณาแก้ไข NOTIFY_CHANNEL ตามที่ต้องการ\r\n";
            for (var property_nrefer in body.nrefer) {
                if (property_nrefer === 'NREFER_AUTO_SEND')
                    content += "// สั่งให้ Auto Send ทำงาน 0=ไม่ส่ง Auto 1=ส่ง Auto\r\n";
                if (property_nrefer === 'NREFER_CRON_SEND') {
                    content += "// เวลาที่ส่ง Auto * * * * *\r\n";
                    content += "// วินาที(0-59) นาที(0-59) ชั่วโมง(0-23) วันที่(1-31) เดือน(1-12) อาทิตย์-เสาร์ (0-6)\r\n";
                    content += "// 0 15 * * * * = ทุกนาทีที่ 15 เช่น 00:15:00, 01:15:00 เป็นต้น\r\n";
                    content += "// 0 */15 * * * * = ทุก 15 นาที เช่น 00:00:00, 00:15:00, 00:30:00, 00:45:00 เป็นต้น\r\n";
                    content += "// 7 0 * * * * = ทุกๆ 1 ชั่วโมง เช่น 00:00:07, 01:00:07, 02:00:07 เป็นต้น\r\n";
                    content += "// 7 0 */2 * * * = ทุกๆ 2 ชั่วโมง เช่น 00:00:07, 02:00:07, 04:00:07 เป็นต้น\r\n";
                }
                content += property_nrefer + '=' + body.nrefer[property_nrefer] + "\r\n";
            }
            content += "\r\n[Notify]\r\n";
            content += "// สำหรับการรับข้อความจาก nRefer แบบ Auto\r\n";
            content += "// กรุณาแก้ไข NOTIFY_CHANNEL ตามที่ต้องการ\r\n";
            for (var property_notify in body.notify) {
                content += property_notify + '=' + body.notify[property_notify] + "\r\n";
            }
            content += "\r\n[JWT]\r\n";
            content += "// สำหรับ JWT Authentication\r\n";
            for (var property in body.jwt) {
                content += property + '=' + body.jwt[property] + "\r\n";
            }
            content += "\r\n";
            content += "// MD5:" + crypto.createHash('md5').update(content).digest('hex');
            fs.appendFile(configFileName, content, async function (err) {
                if (err) {
                    await renameFile(configFileNameBak, configFileName);
                    reject({ message: true, error: err });
                }
                else {
                    let fileDesc;
                    await fs.stat(configFileName, (err, stat) => {
                        if (err) {
                            reject({ statusCode: 500, message: false, result: err });
                        }
                        else {
                            fileDesc = stat;
                            resolve({ statusCode: 200, message: true });
                        }
                    });
                }
            });
        });
    }
    async function reloadPM2(api) {
        return new Promise(async (resolve, reject) => {
            const pm2Name = api.PM2_NAME === '' ? '' : api.PM2_NAME;
            const pm2Instance = +api.PM2_INSTANCE > 0 ? +api.PM2_INSTANCE : 1;
            if (pm2Name !== '' && !/^[\w-]{1,64}$/.test(pm2Name)) {
                return reject(new Error('Invalid PM2_NAME'));
            }
            console.log(' ====> restart PM2:', pm2Name, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
            await shell.exec('tsc');
            await shell.exec("find ./app -name '*.map' -type f -delete");
            await shell.exec('pm2 flush');
            execFile('pm2', ['scale', pm2Name, String(pm2Instance)], (err, stdout, stderr) => {
                console.log(' ====> shellScaling', pm2Name, pm2Instance, stdout || stderr, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
            });
            execFile('pm2', ['restart', pm2Name], (err, stdout, stderr) => {
                console.log(' ====> shellCode', pm2Name, stdout || stderr, err, (0, dayjs_1.default)().locale('th').format('HH:mm:ss.SSS'));
                resolve(true);
            });
        });
    }
    async function renameFile(srcFile, destFile) {
        return new Promise(async (resolve, reject) => {
            fs.rename(srcFile, destFile, function (err) {
                if (err) {
                    reject(false);
                }
                else {
                    resolve(true);
                }
            });
        });
    }
    next();
};
function isValidRequestKey(requestKey) {
    if (typeof requestKey !== 'string' || !process.env.REQUEST_KEY) {
        return false;
    }
    const expected = crypto.createHash('md5').update(process.env.REQUEST_KEY).digest('hex');
    const actual = Buffer.from(requestKey);
    const expectedBuffer = Buffer.from(expected);
    return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
}
const decodeToken = async (request) => {
    const token = request.headers['authorization']?.split(' ')[1] || '';
    if (!token) {
        return null;
    }
    try {
        const decoded = jwt.verify(token);
        return decoded;
    }
    catch (error) {
        return null;
    }
};
module.exports = router;
