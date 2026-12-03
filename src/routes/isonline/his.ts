import { StatusCodes, getReasonPhrase } from 'http-status-codes';
// แก้ไขเพื่อใช้ merged models จาก isonline/ (2026-08-3.model0)
// Imports now point to models/his_merged/ instead of models/isonline/
// import { HisModel } from './../../models/isonline/his.model';
// import { HisHosxpv3Model } from './../../models/isonline/his_hosxpv3.model';
// import { HisHosxpv4Model } from './../../models/isonline/his_hosxpv4.model';
// import { HisSsbModel } from './../../models/isonline/his_ssb.model';
// import { HisInfodModel } from './../../models/isonline/his_infod.model';
// import { HisHimproModel } from './../../models/isonline/his_himpro.model';
// import { HisHiModel } from './../../models/isonline/his_hi.model';
// import { HisHosxppcuModel } from './../../models/isonline/his_hosxppcu.model';
// import { HisJhcisModel } from './../../models/isonline/his_jhcis.model';
// import { HisHospitalOsModel } from './../../models/isonline/his_hospitalos.model';
// import { HisSpdcModel } from './../../models/isonline/his_spdc.model';
// import { HisMdModel } from './../../models/isonline/his_md.model';
// import { HisPmkModel } from './../../models/isonline/his_pmk.model';
// import { HisJhosModel } from './../../models/isonline/his_jhos.model';
// import { HisMedical2020Model } from './../../models/isonline/his_medical2020.model';
// import { HisEmrSoftModel } from '../../models/isonline/his_emrsoft.model';
// import { HisKpstatModel } from '../../models/isonline/his_kpstat.model';
// import { HisMkhospitalModel } from '../../models/isonline/his_mkhospital.model';
// import { HisHaosModel } from '../../models/isonline/his_haos.model';
// import { HisMitnetModel } from '../../models/his/his_mitnet';
// import { HisVpmHModel } from '../../models/his/his_vpm';

import { Jwt } from './../../plugins/jwt';
import dayjs from '../../utils/dayjs';
var jwt = new Jwt();

import HisConnect from '../his/hismodel';
const hisConnect = HisConnect;

const provider = process.env.HIS_PROVIDER.toLowerCase();
// let hisModel: any;

// switch (provider) {
//   case 'ezhosp':
//   case 'ihospital':
//     hisModel = new HisModel(); // HisEzhospModel not copied from isonline
//     break;
//   case 'hosxpv3':
//     hisModel = new HisHosxpv3Model();
//     break;
//   case 'hosxpv4':
//     hisModel = new HisHosxpv4Model();
//     break;
//   case 'ssb':
//     hisModel = new HisSsbModel();
//     break;
//   case 'infod':
//   case 'homc':
//     hisModel = new HisInfodModel();
//     break;
//   case 'hi':
//     hisModel = new HisHiModel();
//     break;
//   case 'himpro':
//     hisModel = new HisHimproModel();
//     break;
//   case 'jhcis':
//     hisModel = new HisJhcisModel();
//     break;
//   case 'hosxppcu':
//     hisModel = new HisHosxppcuModel();
//     break;
//   case 'hospitalos':
//   case 'hospitalosv4':
//     hisModel = new HisHospitalOsModel();
//     break;
//   case 'emrsoft':
//     hisModel = new HisEmrSoftModel();
//     break;
//   case 'jhos':
//     hisModel = new HisJhosModel();
//     break;
//   case 'pmk':
//     hisModel = new HisPmkModel();
//     break;
//   case 'meedee':
//     hisModel = new HisMdModel();
//     break;
//   case 'kpstat':
//     hisModel = new HisKpstatModel();
//     break;
//   case 'spdc':
//     hisModel = new HisSpdcModel();
//     break;
//   case 'mkhospital':
//     hisModel = new HisMkhospitalModel();
//     break;
//   case 'medical2020':
//     hisModel = new HisMedical2020Model();
//     break;
//   case 'haos':
//     hisModel = new HisHaosModel();
//     break;
//   case 'mitnet':
//     hisModel = new HisMitnetModel();
//     break;
//   case 'vpm':
//     hisModel = new HisVpmHModel();
//     break;
//   default:
//     hisModel = new HisModel();
// }

const hisProviderList = ['ihospital', 'hosxpv3', 'hosxpv4', 'hosxppcu', 'infod', 'homc', 'ssb'
  , 'hospitalos', 'jhcis', 'kpstat', 'md', 'mkhospital', 'thiades'
  , 'himpro', 'nemo', 'mypcu', 'emrsoft', 'haos', 'other'];

const router = (fastify, { }, next) => {

  fastify.get('/alive', async (req: any, res: any) => {
    let result: any;
    try {
      result = await hisConnect.testConnect(global.dbHIS);
    } catch (error) {
    }
    try {
      if (!result || !result.connection) {
        result = await hisConnect.testConnect(global.dbHIS);
      }

      res.send({
        statusCode: result?.connection ? StatusCodes.OK : StatusCodes.NO_CONTENT,
        ok: result?.connection,
        version: global.appDetail.version,
        subVersion: global.appDetail.subVersion,
        apiStartTime: global.apiStartTime,
        hisProvider: process.env.HIS_PROVIDER,
        client: process.env.HIS_DB_CLIENT,
        connection: result?.connection,
        charset: result?.charset,
        hospname: result?.hospname
      });
    } catch (error) {
      console.log('alive fail', error.message);
      res.send({
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        hisProvider: process.env.HIS_PROVIDER,
        connection: false,
        message: error.message
      })
    }
  })

  fastify.post('/alive', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    try {
      const result = await hisConnect.getTableName(global.dbHIS);
      if (result && result.length) {
        res.send({
          statusCode: StatusCodes.OK,
          ok: true,
          version: global.appDetail.version,
          subVersion: global.appDetail.subVersion,
          hisProvider: process.env.HIS_PROVIDER,
          connection: true
        });
      } else {
        res.send({
          statusCode: StatusCodes.NO_CONTENT,
          ok: true,
          hisProvider: process.env.HIS_PROVIDER,
          connection: false,
          message: result
        });
      }
    } catch (error) {
      console.log('alive fail', error.message);
      res.send({
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        status: 500,
        ok: false,
        hisProvider: provider,
        connection: false,
        message: error.message
      })
    }
  })

  fastify.post('/showTbl', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    try {
      const result = await hisConnect.getTableName(global.dbHIS);
      res.send({
        statusCode: StatusCodes.OK,
        rows: result
      });
    } catch (error) {
      console.log('showTbl', error.message);
      res.send({
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        message: error.message
      })
    }
  });

  fastify.post('/person', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    let columnName: string = req.body.columnName;
    let searchText: any = req.body.searchText;
    if (columnName && searchText && ['hn', 'cid', 'pid', 'name', 'hid'].includes(columnName)) {
      try {
        // const rows = await hisModel_.getPerson(global.dbHIS, columnName, searchText);
        const rows = await hisConnect.getPerson(global.dbHIS, columnName, searchText);
        res.send({ statusCode: StatusCodes.OK, rows });
      } catch (error) {
        console.log('person', error.message);
        res.send({
          statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
          message: error.message
        })
      }
    } else {
      res.send({
        statusCode: StatusCodes.BAD_REQUEST,
        message: getReasonPhrase(StatusCodes.BAD_REQUEST)
      });
    }
  });

  fastify.post('/opd-service', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    let hn: any = req.body.hn;
    let date: any = req.body.date || null;
    let visitNo: any = req.body.visitNo || '';

    if (visitNo || hn || date) {
      try {
        let columnName: string = '';
        let searchText: any = '';
        if (visitNo) {
          columnName = 'visitNo';
          searchText = visitNo;
        } else if (hn) {
          columnName = 'hn';
          searchText = hn;
        } else {
          columnName = 'date_serv';
          searchText = date;
        }
        // const rows = await hisModel_.getOpdService(global.dbHIS, hn, date, 'vn', visitNo);
        let rows = provider === 'hosxpv3'
          ? await hisConnect.getOpdServiceForIsOnline(global.dbHIS, columnName, searchText, date)
          : await hisConnect.getService(global.dbHIS, columnName, searchText, date);
        // if (rows.length > 0 && !visitNo && hn && date) {
        //   rows = rows.filter((row: any) => row.hn === hn && row.date_serv === date);
        // }
        res.send({ statusCode: StatusCodes.OK, rows });
      } catch (error) {
        console.log('opd-service', error.message);
        res.send({
          statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
          message: error.message
        })
      }
    } else {
      res.send({
        statusCode: StatusCodes.BAD_REQUEST,
        message: getReasonPhrase(StatusCodes.BAD_REQUEST)
      })
    }
  });

  fastify.post('/opd-service-by-vn', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    let visitNo: any = req.body.visitNo;
    let where: any = req.body.where;
    if (visitNo) {
      try {

        // ย้ายไปใช้ his model แทน isonline model
        // const rows = await hisModel_.getOpdServiceByVN(global.dbHIS, visitNo, where);
        const rows = await hisConnect.getService(global.dbHIS, 'visitNo', visitNo);
        
        res.send({ statusCode: StatusCodes.OK, rows });
      } catch (error) {
        console.log('opd-service-by-vn', error.message);
        res.send({
          statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
          message: error.message
        })
      }
    } else {
      res.send({
        statusCode: StatusCodes.BAD_REQUEST,
        message: getReasonPhrase(StatusCodes.BAD_REQUEST)
      })
    }
  });

  fastify.post('/opd-diagnosis', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    let visitNo: string = req.body.visitNo || req.body.vn;

    if (visitNo) {
      try {
        // const result = await hisModel__.getDiagnosisOpd(global.dbHIS, visitNo);
        const result = await hisConnect.getDiagnosisOpd(global.dbHIS, visitNo);
        res.send({
          statusCode: StatusCodes.OK,
          version: global.appDetail.version,
          subVersion: global.appDetail.subVersion,
          hisProvider: process.env.HIS_PROVIDER,
          reccount: result.length,
          rows: result
        });
      } catch (error) {
        console.log('opd-diagnosis', error.message);
        res.send({
          statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
          message: error.message
        })
      }
    } else {
      res.send({
        statusCode: StatusCodes.BAD_REQUEST,
        message: getReasonPhrase(StatusCodes.BAD_REQUEST)
      })
    }
  });

  fastify.post('/opd-diagnosis-vwxy', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    let date: any = req.body.date || dayjs().format('YYYY-MM-DD');
    try {
      const rows = await hisConnect.getDiagnosisOpdVWXY(global.dbHIS, date);
      res.send({ statusCode: StatusCodes.OK, rows });
    } catch (error) {
      console.log('opd-diagnosis-vwxy', error.message);
      res.send({
        statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
        message: error.message
      })
    }
  });

  fastify.post('/accident', { preHandler: [fastify.authenticate] }, async (req: any, reply: any) => {

    const visitNo = req.body.visitNo;
    const hospcode = req.body.hospcode || process.env.HOSPCODE;

    if (!visitNo) {
      reply.status(StatusCodes.BAD_REQUEST).send({ statusCode: StatusCodes.BAD_REQUEST, message: getReasonPhrase(StatusCodes.BAD_REQUEST) })
      return;
    }

    try {
      const rows = await hisConnect.getAccident(global.dbHIS, visitNo, hospcode);
      reply.status(StatusCodes.OK).send({ statusCode: StatusCodes.OK, rows });
    } catch (error) {
      console.log('accident', error.message);
      reply.status(StatusCodes.INTERNAL_SERVER_ERROR).send({ statusCode: StatusCodes.INTERNAL_SERVER_ERROR, message: error.message })
    }
  })

  async function decodeToken(req) {
    let token: string = null;
    if (req.headers.authorization && req.headers.authorization.split(' ')[0] === 'Bearer') {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.body && req.body.token) {
      token = req.body.token;
    }
    try {
      return await jwt.verify(token);
    } catch (error) {
      console.log('jwtVerify', error);
      return null;
    }
  }

  next();
}

module.exports = router;
