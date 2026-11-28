import { StatusCodes, getReasonPhrase } from 'http-status-codes';
import dayjs from '../../utils/dayjs';
const crypto = require('crypto');

import { IsLoginModel } from '../../models/isonline/login';
import { checkLoginCode } from '../../middleware/moph-refer';
const loginModel = new IsLoginModel()

const router = (fastify, { }, next) => {
  fastify.post('/login-by-code', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } }
  }, async (req: any, res: any) => {
    let body: any = req.body;
    let loginCode = body?.loginCode;
    if (typeof loginCode === 'string' && loginCode.trim().length > 0 && loginCode.length <= 128) {
      try {
        const data = await checkLoginCode(loginCode);
        if (data && (data.statusCode === 200 || data.status === 200 || data.status === 1)) {
          let today = dayjs().format('YYYY-MM-DD HH:mm:ss');
          let expire = dayjs().add(3, 'hours').format('YYYY-MM-DD HH:mm:ss');
          // random, non-guessable identifier - must not be derived from predictable data
          const tokenKey = crypto.randomBytes(32).toString('hex');
          const payload = {
            hcode: process.env.HOSPCODE,
            tokenKey: tokenKey,
            create: today,
            expire: expire
          };
          const token = fastify.jwt.sign(payload, { expiresIn: '8h' });
          return res.send({
            statusCode: StatusCodes.OK,
            token: token, data
          });
        } else {
          return res.send({
            statusCode: data?.statusCode || data?.status || StatusCodes.BAD_REQUEST,
            message: 'Invalid login code'
          });
        }
      } catch (error: any) {
        console.error('login-by-code error:', error.message);
        return res.send({
          statusCode: 500,
          message: 'Login failed, please try again later'
        });
      }
    } else {
      return res.send({
        statusCode: StatusCodes.UNAUTHORIZED,
        message: getReasonPhrase(StatusCodes.UNAUTHORIZED)
      })
    }
  })

  fastify.post('/token-status/:tokenKey', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    let tokenKey = req.params.tokenKey;
    // only the owner of the token may check its status - do not trust the URL param alone
    if (tokenKey && req.user?.tokenKey && req.user.tokenKey === tokenKey) {
      try {
        const result = await loginModel.checkToken(global.dbISOnline, tokenKey);
        if (result.length) {

          res.send({
            statusCode: StatusCodes.OK,
            status: StatusCodes.OK,
            ok: true,
            rows: result
          });
        } else {
          res.send({
            statusCode: StatusCodes.BAD_REQUEST,
            status: StatusCodes.BAD_REQUEST,
            ok: false,
            message: 'Invalid token'
          });
        }
      } catch (error) {
        res.send({
          statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
          status: StatusCodes.INTERNAL_SERVER_ERROR,
          ok: false,
          message: error.message
        });
      }
    } else {
      res.send({
        statusCode: StatusCodes.FORBIDDEN,
        status: StatusCodes.FORBIDDEN,
        ok: false,
        message: getReasonPhrase(StatusCodes.FORBIDDEN)
      });
    }
  })

  fastify.post('/token-status__/:tokenKey', { preHandler: [fastify.authenticate] }, async (req: any, res: any) => {
    if (!(await verifyToken(req, res))) {
      return;
    }

    let tokenKey = req.params.tokenKey;
    if (tokenKey) {
      loginModel.checkToken(global.dbISOnline, tokenKey)
        .then((results: any) => {
          if (results.length) {
            res.send({
              statusCode: StatusCodes.OK,
              status: 200,
              ok: true,
              rows: results
            })
          } else {
            res.send({
              statusCode: StatusCodes.BAD_REQUEST,
              status: 400,
              ok: false,
              message: 'Invalid token'
            })
          }
        })
        .catch(err => {
          console.log('token-status', err.message);
          res.send({
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            status: 500,
            ok: false,
            message: err.message
          });
        })

    } else {
      res.send({
        statusCode: StatusCodes.BAD_REQUEST,
        status: 400,
        ok: false,
        message: 'Token not found'
      })
    }
  })

  async function verifyToken(req, res) {
    let token: string = null;

    if (req.headers.authorization && req.headers.authorization.split(' ')[0] === 'Bearer') {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.query && req.query.token) {
      token = req.query.token;
    } else if (req.body && req.body.token) {
      token = req.body.token;
    }

    try {
      await fastify.jwt.verify(token);
      return true;
    } catch (error) {
      console.log('authen fail!', error.message);
      res.status(StatusCodes.UNAUTHORIZED).send({
        statusCode: StatusCodes.UNAUTHORIZED,
        message: error.message
      })
    }
  }

  next();
}

export default router;
