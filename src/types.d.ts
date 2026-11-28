import 'fastify';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: any;
    hospcode: string;
  }
  interface FastifyRequest {
    user: any;      // from JWT.verify token
    ipAddr: string;
  }
}