"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const HttpStatus = __importStar(require("http-status-codes"));
const dayjs_1 = __importDefault(require("../../utils/dayjs"));
var http = require('http');
var querystring = require('querystring');
const request = require('request');
let apiVersion = global.appDetail.version;
let subVersion = global.appDetail.subVersion;
const router = (fastify, {}, next) => {
    var db = global.dbHIS;
    fastify.get('/sending-process/:?date', async (req, reply) => {
        const now = (0, dayjs_1.default)().locale('th').format('YYYY-MM-DD');
        const trust = req.headers.host.search('localhost|127.0.0.1') > -1;
        const apiKey = process.env?.MOPH_ERP_APIKEY || process.env.NREFER_APIKEY;
        const secretKey = process.env?.MOPH_ERP_SECRETKEY || process.env.NREFER_SECRETKEY;
        const date = req.params.date || now;
        if (!trust || !apiKey || !secretKey) {
            reply.status(HttpStatus.UNAUTHORIZED).send({ statusCode: HttpStatus.UNAUTHORIZED, message: HttpStatus.getStatusText(HttpStatus.UNAUTHORIZED) });
        }
        let tokenLocal = '';
        let tokenNRefer = '';
        try {
            const resultLocalToken = await getLocalToken();
            if (resultLocalToken.token) {
                tokenLocal = resultLocalToken.token;
            }
        }
        catch (err) {
            reply.status(HttpStatus.OK).send({ statusCode: HttpStatus.BAD_REQUEST, message: HttpStatus.getStatusText(HttpStatus.BAD_REQUEST), error: err.message });
            return false;
        }
        try {
            const result = await getNReferToken(apiKey, secretKey);
            if (result.statusCode && result.statusCode === 200 && result.token) {
                tokenNRefer = result.token;
            }
            else {
                reply.status(HttpStatus.OK).send({ statusCode: HttpStatus.BAD_REQUEST, message: HttpStatus.getStatusText(HttpStatus.BAD_REQUEST), error: result.message });
                return false;
            }
        }
        catch (error) {
            reply.status(HttpStatus.OK).send({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: HttpStatus.getStatusText(HttpStatus.INTERNAL_SERVER_ERROR), error: error.message });
            return false;
        }
        ;
        let referOut = [];
        let noCases = 0;
        if (tokenNRefer) {
            try {
                const resultReferout = await getReferOut(tokenLocal, date);
                if (resultReferout.statusCode === 200) {
                    referOut = resultReferout.rows;
                }
                else {
                    reply.status(HttpStatus.OK).send({
                        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
                        message: HttpStatus.getStatusText(HttpStatus.INTERNAL_SERVER_ERROR),
                        error: resultReferout.message
                    });
                    return false;
                }
            }
            catch (error) {
                console.log('referOut error:', error.message);
                reply.status(HttpStatus.OK).send({
                    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
                    message: HttpStatus.getStatusText(HttpStatus.INTERNAL_SERVER_ERROR),
                    error: error.message
                });
                return false;
            }
        }
        else {
            reply.status(HttpStatus.OK).send({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: HttpStatus.getStatusText(HttpStatus.INTERNAL_SERVER_ERROR) });
            return false;
        }
        if (referOut.length) {
            noCases = referOut.length;
            const person = [];
            console.log('referout', noCases);
            referOut.forEach((row, index) => {
                try {
                    const formData = {
                        hospcode: row.hospcode,
                        hn: row.hn
                    };
                    getData('person', tokenLocal, formData)
                        .then((resultGetData) => {
                        if (resultGetData.statusCode === 200) {
                            sendPerson('person', tokenNRefer, resultGetData.rows)
                                .then((resultSavePerson) => {
                                console.log('save person:', resultSavePerson);
                                person.push(resultGetData.rows[0]);
                                console.log(resultGetData.rows[0].hn, resultGetData.rows[0].fname);
                            });
                        }
                    });
                }
                catch (err) {
                }
            });
        }
        setTimeout(() => {
            try {
                const result = expireToken(tokenNRefer);
            }
            catch (error) {
                reply.status(HttpStatus.OK).send({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: HttpStatus.getStatusText(HttpStatus.INTERNAL_SERVER_ERROR) });
                return false;
            }
            reply.status(HttpStatus.OK).send({ statusCode: HttpStatus.OK, message: noCases });
        }, 5000);
    });
    next();
};
async function getLocalToken() {
    const apiHttpProtocol = (process.env.HTTPS && +process.env.HTTPS === 1) ? 'https' : 'http';
    const apiPort = process.env.PORT;
    const url = `${apiHttpProtocol}://127.0.0.1:${apiPort}/get-token`;
    const options = {
        url: url,
        method: 'GET'
    };
    return new Promise((resolve, reject) => {
        request(options, function (error, response, body) {
            if (!error && response.statusCode === 200) {
                resolve(JSON.parse(body));
            }
            else {
                reject(error);
            }
        });
    });
}
async function getToken(apiKey, secretKey) {
    let url = process.env.NREFER_API_URL;
    url += url.substr(-1, 1) === '/' ? '' : '/';
    const postData = querystring.stringify({
        apiKey: apiKey, secretKey: secretKey
    });
    const options = {
        hostname: process.env.NREFER_URL,
        port: process.env.NREFER_PORT,
        path: process.env.NREFER_PATH + '/login/api-key',
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Source-Agent': 'HISConnect-' + apiVersion + '-' + subVersion + '-' + (process.env.HOSPCODE || 'hosp') + '-' + (0, dayjs_1.default)().format('x') + '-' + Math.random().toString(36).substring(2, 10),
            'Content-Length': Buffer.byteLength(postData)
        }
    };
    let ret = '';
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
                ret += chunk;
            });
            res.on('end', () => {
                const data = JSON.parse(ret);
                resolve(data);
            });
        });
        req.on('error', (e) => {
            reject(e);
        });
        req.write(postData);
        req.end();
    });
}
async function getNReferToken(apiKey, secretKey) {
    let url = process.env.NREFER_API_URL;
    url += url.substr(-1, 1) === '/' ? '' : '/';
    const postData = querystring.stringify({
        apiKey: apiKey, secretKey: secretKey
    });
    const options = {
        hostname: process.env.NREFER_URL,
        port: process.env.NREFER_PORT,
        path: process.env.NREFER_PATH + '/login/get-token',
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(postData)
        }
    };
    let ret = '';
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
                ret += chunk;
            });
            res.on('end', () => {
                const data = JSON.parse(ret);
                resolve(data);
            });
        });
        req.on('error', (e) => {
            reject(e);
        });
        req.write(postData);
        req.end();
    });
}
async function expireToken(token) {
    let url = process.env.NREFER_API_URL;
    url += url.substr(-1, 1) === '/' ? '' : '/';
    const postData = querystring.stringify({
        token: token
    });
    const options = {
        hostname: process.env.NREFER_URL,
        port: process.env.NREFER_PORT,
        path: process.env.NREFER_PATH + '/login/expire-token',
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Bearer ${token}`,
            'Content-Length': Buffer.byteLength(postData)
        }
    };
    let ret = '';
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
                ret += chunk;
            });
            res.on('end', () => {
                const data = JSON.parse(ret);
                resolve(data);
            });
        });
        req.on('error', (e) => {
            reject(e);
        });
        req.write(postData);
        req.end();
    });
}
async function getReferOut(tokenLocal, date) {
    const apiHttpProtocol = (process.env.HTTPS && +process.env.HTTPS === 1) ? 'https' : 'http';
    const apiPort = process.env.PORT;
    const url = `${apiHttpProtocol}://127.0.0.1:${apiPort}/refer/referout`;
    const postData = querystring.stringify({
        date: date, hospcode: process.env.HOSPCODE
    });
    const options = {
        url: url,
        method: 'POST',
        headers: {
            'User-Agent': 'Super Agent/0.0.1',
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Bearer ${tokenLocal}`,
            'Content-Length': Buffer.byteLength(postData)
        },
        form: { date: date, hospcode: process.env.HOSPCODE }
    };
    return new Promise((resolve, reject) => {
        request(options, function (error, response, body) {
            if (!error && response.statusCode === 200) {
                resolve(JSON.parse(body));
            }
            else {
                reject(error);
            }
        });
    });
}
async function getData(routeName, tokenLocal, postData) {
    const apiHttpProtocol = (process.env.HTTPS && +process.env.HTTPS === 1) ? 'https' : 'http';
    const apiPort = process.env.PORT;
    const url = `${apiHttpProtocol}://127.0.0.1:${apiPort}/refer/${routeName}`;
    const formData = querystring.stringify(postData);
    const options = {
        url: url,
        method: 'POST',
        headers: {
            'User-Agent': 'Super Agent/0.0.1',
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Bearer ${tokenLocal}`,
            'Content-Length': Buffer.byteLength(formData)
        },
        form: postData
    };
    return new Promise((resolve, reject) => {
        request(options, function (error, response, body) {
            if (!error && response.statusCode === 200) {
                resolve(JSON.parse(body));
            }
            else {
                reject(error);
            }
        });
    });
}
async function sendPerson(tableName, tokenNRefer, data) {
    let url = process.env.NREFER_API_URL;
    url += url.substr(-1, 1) === '/' ? '' : '/';
    url += 'ws/save-person';
    const formData = { token: tokenNRefer, tableName: tableName, data: JSON.stringify(data) };
    const postData = querystring.stringify(formData);
    const options = {
        url: url,
        method: 'POST',
        headers: {
            'User-Agent': 'Super Agent/0.0.1',
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Bearer ${tokenNRefer}`,
            'Content-Length': Buffer.byteLength(postData)
        },
        form: formData
    };
    return new Promise((resolve, reject) => {
        request(options, function (error, response, body) {
            if (!error && response.statusCode === 200) {
                resolve(JSON.parse(body));
            }
            else {
                reject(error);
            }
        });
    });
}
module.exports = router;
