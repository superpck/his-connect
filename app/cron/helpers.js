"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTimestamp = getTimestamp;
exports.getErrorMessage = getErrorMessage;
exports.withTimeout = withTimeout;
const dayjs_1 = __importDefault(require("../utils/dayjs"));
function getTimestamp() {
    return (0, dayjs_1.default)().format('HH:mm:ss');
}
function getErrorMessage(error) {
    return error?.message || String(error);
}
function withTimeout(promise, timeoutMs, label) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            reject(new Error(`${label} exceeded ${timeoutMs}ms`));
        }, timeoutMs);
        promise
            .then((result) => {
            clearTimeout(timeout);
            resolve(result);
        })
            .catch((error) => {
            clearTimeout(timeout);
            reject(error);
        });
    });
}
