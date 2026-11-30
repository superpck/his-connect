"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const knex_1 = __importDefault(require("knex"));
let queryTimeout = Number(process.env.QUERY_TIMEOUT_SEC || 30);
queryTimeout = queryTimeout > 5 && queryTimeout < 120 ? queryTimeout : 30;
const isOracleUsed = process.env.HIS_DB_CLIENT?.toLowerCase() === 'oracledb' ||
    process.env.KIOSK_DB_CLIENT?.toLowerCase() === 'oracledb';
if (isOracleUsed) {
    const oracledb = require('oracledb');
    const libDir = process.env.HIS_DB_LIBDIR || process.env.KIOSK_DB_LIBDIR;
    if (libDir) {
        oracledb.initOracleClient({ libDir });
    }
}
const timezone = 'Asia/Bangkok';
function defaultPortFor(client) {
    switch ((client || '').toLowerCase()) {
        case 'oracledb': return 1521;
        case 'mssql': return 1433;
        case 'pg':
        case 'postgres':
        case 'postgresql': return 5432;
        default: return 3306;
    }
}
const options = {
    HIS: {
        client: process.env.HIS_DB_CLIENT || 'mysql2',
        connection: {
            host: process.env.HIS_DB_HOST,
            user: process.env.HIS_DB_USER,
            password: process.env.HIS_DB_PASSWORD,
            database: process.env.HIS_DB_NAME,
            connectString: process.env.HIS_DB_CONNECT_STRING,
            port: Number(process.env.HIS_DB_PORT) || defaultPortFor(process.env.HIS_DB_CLIENT),
            charset: process.env.HIS_DB_CHARSET || null,
            schema: process.env.HIS_DB_SCHEMA || 'public',
            encrypt: process.env.HIS_DB_ENCRYPT || null,
            timezone
        }
    },
    KIOSK: {
        client: process.env.KIOSK_DB_CLIENT || 'mysql2',
        connection: {
            host: process.env.KIOSK_DB_HOST,
            user: process.env.KIOSK_DB_USER,
            password: process.env.KIOSK_DB_PASSWORD,
            database: process.env.KIOSK_DB_NAME || 'kiosk',
            connectString: process.env.KIOSK_DB_CONNECT_STRING,
            port: Number(process.env.KIOSK_DB_PORT) || defaultPortFor(process.env.KIOSK_DB_CLIENT),
            charset: process.env.KIOSK_DB_CHARSET || null,
            schema: process.env.KIOSK_DB_SCHEMA,
            encrypt: process.env.KIOSK_DB_ENCRYPT ?? true,
            timezone
        }
    }
};
const getServerTimeoutSql = (versionStr) => {
    const str = String(versionStr || '');
    const isMaria = /mariadb/i.test(str);
    const m = str.replace(/^5\.5\.5-/, '').match(/(\d+)\.(\d+)\.(\d+)/);
    if (!m)
        return null;
    const ver = +m[1] * 1e6 + +m[2] * 1e3 + +m[3];
    if (isMaria) {
        return ver >= 10001001 ? `SET SESSION max_statement_time = ${queryTimeout}` : null;
    }
    return ver >= 5007008 ? `SET SESSION max_execution_time = ${queryTimeout * 1000}` : null;
};
const dbConnection = (type = 'HIS') => {
    type = type.toUpperCase();
    const config = options[type];
    const connection = config.connection;
    config.client = config.client ? config.client.toLowerCase() : 'mysql2';
    const envPrefix = type === 'ISONLINE' ? 'IS' : type;
    const isOracleConnectString = config.client === 'oracledb' && Boolean(connection.connectString);
    const requiredFields = isOracleConnectString ? ['user'] : ['host', 'user', 'database'];
    const missing = requiredFields.filter((field) => !connection[field]);
    if (missing.length > 0) {
        throw new Error(`[db:${type}] Missing required DB connection field(s): ${missing.join(', ')}. Check ${envPrefix}_DB_HOST/${envPrefix}_DB_USER/${envPrefix}_DB_NAME environment variables.`);
    }
    let opt = {};
    if (config.client == 'mssql') {
        opt = {
            client: config.client,
            connection: {
                server: connection.host,
                user: connection.user,
                password: connection.password,
                database: connection.database,
                requestTimeout: queryTimeout * 1000,
                options: {
                    port: +connection.port,
                    schema: connection.schema,
                    trustServerCertificate: connection?.trustServerCertificate !== false
                }
            }
        };
        if (connection?.encrypt) {
            opt.connection.encrypt = connection?.encrypt === false ? false : 'strict';
        }
    }
    else if (config.client == 'oracledb') {
        opt = {
            client: 'oracledb',
            connection: {
                connectString: connection.connectString || `${connection.host}:${connection.port || 1521}/${connection.database}`,
                user: connection.user,
                password: connection.password
            },
            pool: {
                min: 2, max: 10,
                afterCreate: (conn, done) => {
                    conn.callTimeout = queryTimeout * 1000;
                    done(null, conn);
                }
            },
        };
    }
    else if (config.client == 'pg') {
        opt = {
            client: config.client,
            connection: {
                host: connection.host,
                port: +connection.port,
                user: connection.user,
                password: connection.password,
                searchPath: [connection.schema || 'public'],
                database: connection.database,
                statement_timeout: queryTimeout * 1000
            },
            pool: {
                min: 0,
                max: 10,
            }
        };
    }
    else {
        opt = {
            client: config.client,
            connection: {
                host: connection.host,
                port: +connection.port,
                user: connection.user,
                password: connection.password,
                database: connection.database
            },
            pool: {
                min: 0,
                max: 10,
                afterCreate: (conn, done) => {
                    conn.query('SELECT VERSION() AS v', (err, rows) => {
                        const sql = err ? null : getServerTimeoutSql(rows?.[0]?.v);
                        if (!sql)
                            return done(null, conn);
                        conn.query(sql, () => done(null, conn));
                    });
                }
            },
            debug: false,
        };
        if (config.client.includes('mysql') && connection?.charset?.trim()) {
            opt.connection.charset = connection.charset.trim();
        }
    }
    return (0, knex_1.default)(opt);
};
module.exports = dbConnection;
