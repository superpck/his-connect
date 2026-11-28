import { Knex } from 'knex';
import dayjs from '../../utils/dayjs';
const maxLimit = 250;
const hcode = process.env.HOSPCODE;
const dbName = process.env.HIS_DB_NAME;
const dbClient = process.env.HIS_DB_CLIENT;

export class HisJhcisUbonModel {
    check() {
        return true;
    }

}
