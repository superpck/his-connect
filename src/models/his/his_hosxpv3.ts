import { Knex } from 'knex';
import dayjs from '../../utils/dayjs';
const maxLimit = 250;
const hn_len = +process.env.HN_LENGTH || 6;
let hisHospcode = process.env.HOSPCODE;
const dbClient = process.env.HIS_DB_CLIENT ? process.env.HIS_DB_CLIENT.toLowerCase() : 'mysql2';

const getHospcode = async () => {
  try {
    if (typeof global.dbHIS === 'function') {
      let row = await global.dbHIS('opdconfig').select('hospitalcode').first();
      hisHospcode = row ? row.hospitalcode : process.env.HOSPCODE;
      // console.log('hisHospcode v.4', hisHospcode);
    } else {
      // console.log('Default HOSPCODE:', hisHospcode);
    }
  } catch (error) {
    console.error('Error in getHospcode:', error);
    // Fallback to environment variable
    // console.log('Default HOSPCODE:', hisHospcode);
  }
}
const getDatetimeExpr = (db: Knex, dateCol: string, timeCol: string): any => {
  const clientType = (db.client?.config?.client || dbClient).toLowerCase();
  switch (clientType) {
    case 'pg':
    case 'postgres':
    case 'postgresql':
      return db.raw(`${dateCol}::text || ' ' || ${timeCol}::text`);
    case 'mssql':
      return db.raw(`CAST(${dateCol} AS VARCHAR) + ' ' + CAST(${timeCol} AS VARCHAR)`);
    case 'oracledb':
      return db.raw(`${dateCol} || ' ' || ${timeCol}`);
    default:
      return db.raw(`CONCAT(${dateCol}, ' ', ${timeCol})`);
  }
};

export class HisHosxpv3Model {
  constructor() {
    getHospcode();
  }

  check() {
    return true;
  }

  async testConnect(db: Knex) {
    let result: any;
    result = await global.dbHIS('opdconfig').first();
    const hospname = result?.hospitalname || result?.hospitalcode || null;

    result = await db('patient').select('hn').limit(1);
    const connection = result && (result.patient || result.length > 0) ? true : false;

    let charset: any = '';
    if (process.env.HIS_DB_CLIENT.toLowerCase().includes('mysql')) {
      result = await db('information_schema.SCHEMATA')
        .select('DEFAULT_CHARACTER_SET_NAME')
        .where('SCHEMA_NAME', process.env.HIS_DB_NAME)
        .first();
      charset = result?.DEFAULT_CHARACTER_SET_NAME || '';
    }
    return { hospname, connection, charset };
  }

  getTableName(db: Knex, dbName = process.env.HIS_DB_NAME) {
    return db('information_schema.tables')
      .select('table_name')
      .where('table_schema', '=', dbName);
  }

  // รหัสห้องตรวจ
  getDepartment(db: Knex, depCode: string = '', depName: string = '') {
    let sql = db('clinic');
    if (depCode) {
      sql.where('clinic', depCode);
    } else if (depName) {
      sql.whereLike('name', `%${depName}%`)
    }
    return sql
      .select('clinic as department_code', 'name as department_name',
        `'-' as moph_code`)
      .select(db.raw(`CASE WHEN LOCATE('ฉุกเฉิน', name) > 0 THEN 1 ELSE 0 END as emergency`))
      .orderBy('name')
      .limit(maxLimit);
  }

  // รหัส Ward
  async getWard_(db: Knex, wardCode: string = '', wardName: string = '') {
    const subQuery = db('ward')
      .select('*')
      .select(db.raw('SUBSTRING(ward_export_code, 4, 3) as sub_code_3'))
      .select(db.raw('SUBSTRING(ward_export_code, 4, 1) as sub_code_1'))
      .as('w');

    const sql = db.select('*').from(subQuery);

    if (wardCode) {
      sql.where('w.ward', wardCode);
    } else if (wardName) {
      const op = db.client.driverName === 'pg' ? 'ilike' : 'like';
      sql.where('w.name', op, `%${wardName}%`);
    }

    return sql.select([
      'w.ward as wardcode',
      'w.name as wardname',
      'w.ward_export_code as std_code',

      // เรียกใช้ sub_code ที่เตรียมไว้ได้เลย โค้ดจะสั้นลง
      db.raw(`CASE 
                WHEN sub_code_3 IN ('602','603','604','606','607','608','609') THEN 0 
                WHEN sub_code_1 IN ('2','3','4','5') THEN 0
                ELSE bedcount 
              END as bed_normal`),

      db.raw("CASE WHEN sub_code_3 = '602' THEN bedcount ELSE 0 END as imc"),
      db.raw("CASE WHEN sub_code_3 = '603' THEN bedcount ELSE 0 END as bed_extra"),
      db.raw("CASE WHEN sub_code_3 = '604' THEN bedcount ELSE 0 END as bed_minithanyaruk"),
      db.raw("CASE WHEN sub_code_3 = '606' THEN bedcount ELSE 0 END as bed_special"),
      db.raw("CASE WHEN sub_code_3 = '607' THEN bedcount ELSE 0 END as homeward"),
      db.raw("CASE WHEN sub_code_3 = '608' THEN bedcount ELSE 0 END as lr"),
      db.raw("CASE WHEN sub_code_3 = '609' THEN bedcount ELSE 0 END as clip"),

      db.raw("CASE WHEN sub_code_1 = '2' THEN bedcount ELSE 0 END as bed_icu"),
      db.raw("CASE WHEN sub_code_1 = '3' THEN bedcount ELSE 0 END as bed_semi"),
      db.raw("CASE WHEN sub_code_1 = '4' THEN bedcount ELSE 0 END as bed_stroke"),
      db.raw("CASE WHEN sub_code_1 = '5' THEN bedcount ELSE 0 END as bed_burn"),

      db.raw("CASE WHEN w.ward_active = 'Y' THEN 1 ELSE 0 END as isactive")
    ])
      .where('w.ward', '<>', '')
      .whereNotNull('w.ward')
      .orderBy('w.ward')
      .limit(maxLimit);
  }
  async getWard(db: Knex, wardCode: string = '', wardName: string = '') {
    let query = db('ward')
      .leftJoin('roomno', 'ward.ward', 'roomno.ward')
      .leftJoin('bedno', 'roomno.roomno', 'bedno.roomno')
      .leftJoin('bed_status_type', 'bedno.bed_status_type_id', 'bed_status_type.bed_status_type_id');
    if (wardCode) {
      query.where('ward.ward', wardCode);
    } else if (wardName) {
      const op = db.client.driverName === 'pg' ? 'ilike' : 'like';
      query.where('ward.name', op, `%${wardName}%`);
    }
    const substr1 = (col: string) => db.client.driverName === 'pg'
      ? db.raw('SUBSTRING(?? FROM 4 FOR 1)', [col])
      : db.raw('SUBSTRING(??,4,1)', [col]);
    const substr3 = (col: string) => db.client.driverName === 'pg'
      ? db.raw('SUBSTRING(?? FROM 4 FOR 3)', [col])
      : db.raw('SUBSTRING(??,4,3)', [col]);

    const result = await query.select(
      db.raw('? AS hospcode', [hisHospcode]),
      db.raw('ward.ward as wardcode'),
      db.raw('ward.name as wardname'),
      db.raw('ward.ward_export_code as std_code'),
      db.raw("CASE WHEN ward.ward_active = 'Y' THEN 1 ELSE 0 END as isactive"),
      'ward.bedcount', db.raw('? as bed_normal', [0]),
      db.raw("CASE WHEN " + substr1('ward.ward_export_code').toString() + " = '2' THEN ward.bedcount ELSE 0 END as bed_icu"),
      db.raw("CASE WHEN " + substr1('ward.ward_export_code').toString() + " = '3' THEN ward.bedcount ELSE 0 END as bed_semi"),
      db.raw("CASE WHEN " + substr1('ward.ward_export_code').toString() + " = '4' THEN ward.bedcount ELSE 0 END as bed_stroke"),
      db.raw("CASE WHEN " + substr1('ward.ward_export_code').toString() + " = '5' THEN ward.bedcount ELSE 0 END as bed_burn"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " IN ('601','602') THEN ward.bedcount ELSE 0 END as imc"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " = '603' THEN ward.bedcount ELSE 0 END as bed_extra"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " = '604' THEN ward.bedcount ELSE 0 END as bed_minithanyaruk"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " = '606' THEN ward.bedcount ELSE 0 END as bed_special"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " = '607' THEN ward.bedcount ELSE 0 END as homeward"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " = '608' THEN ward.bedcount ELSE 0 END as lr"),
      db.raw("CASE WHEN " + substr3('ward.ward_export_code').toString() + " = '609' THEN ward.bedcount ELSE 0 END as clip"),
      db.raw("SUM(CASE WHEN bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as active_bed"),
      db.raw("SUM(CASE WHEN bed_status_type.is_available = 'Y' THEN 0 ELSE 1 END) as inactive_bed"),
      db.raw("SUM(CASE WHEN " + substr1('bedno.export_code').toString() + " = '2' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_icu"),
      db.raw("SUM(CASE WHEN " + substr1('bedno.export_code').toString() + " = '3' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_semi"),
      db.raw("SUM(CASE WHEN " + substr1('bedno.export_code').toString() + " = '4' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_stroke"),
      db.raw("SUM(CASE WHEN " + substr1('bedno.export_code').toString() + " = '5' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_burn"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " IN ('601','602') AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_imc"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " = '603' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_extra"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " = '604' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_minithanyaruk"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " = '606' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_special"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " = '607' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_homeward"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " = '608' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_lr"),
      db.raw("SUM(CASE WHEN " + substr3('bedno.export_code').toString() + " = '609' AND bed_status_type.is_available = 'Y' THEN 1 ELSE 0 END) as bedno_clip")
    )
      .where('ward.ward', '<>', '')
      .whereNotNull('ward.ward')
      .groupBy([
        'ward.ward',
        'ward.name',
        'ward.ward_export_code',
        'ward.bedcount',
        'ward.ward_active'
      ])
      .orderBy('ward.ward');

    result.forEach((item: any) => {
      if (!item.bedcount || item.bedcount == 0) {
        item.active_bed = Number(item.active_bed);
        item.inactive_bed = Number(item.inactive_bed);
        item.bedcount = item.active_bed;
        item.bed_icu = Number(item.bedno_icu);
        item.bed_semi = Number(item.bedno_semi);
        item.bed_stroke = Number(item.bedno_stroke);
        item.bed_burn = Number(item.bedno_burn);
        item.imc = Number(item.bedno_imc);
        item.bed_extra = Number(item.bedno_extra);
        item.bed_minithanyaruk = Number(item.bedno_minithanyaruk);
        item.bed_special = Number(item.bedno_special);
        item.homeward = Number(item.bedno_homeward);
        item.lr = Number(item.bedno_lr);
        item.clip = Number(item.bedno_clip);
      }
      item.bed_normal = item.bedcount - item.bed_icu - item.bed_semi - item.bed_stroke - item.bed_burn - item.imc - item.bed_extra - item.bed_minithanyaruk - item.bed_special - item.homeward - item.lr - item.clip;
      item.bed_normal = item.bed_normal < 0 ? 0 : item.bed_normal;
    });
    return result;
  }

  // รายละเอียดแพทย์
  getDr(db: Knex, drCode: string = '', drName: string = '') {
    let sql = db('doctor');
    if (drCode) {
      sql.where('code', drCode);
    } else if (drName) {
      sql.whereLike('name', `%${drName}%`)
    }
    return sql
      .select('code as dr_code', 'licenseno as dr_license_code',
        'name as dr_name', 'expire as expire_date')
      .whereRaw(`LEFT(licenseno,1) IN ('ว','ท')`)
      .limit(maxLimit);
  }

  //select รายชื่อเพื่อแสดงทะเบียน refer
  async getReferOut(db: Knex, date: any, hospCode = hisHospcode, visitNo: string = null) {
    const filter = visitNo ? visitNo : date;
    const filterText = visitNo ? 'r.vn =?' : 'r.refer_date =?';

    const sql = `
        SELECT (SELECT hospitalcode FROM opdconfig ) AS hospcode,
            concat(r.refer_date, ' ', r.refer_time) AS refer_date,
            r.refer_number AS referid,
            case when r.refer_hospcode then r.refer_hospcode else r.hospcode end AS hosp_destination,
            r.hn AS PID, r.hn AS hn, pt.cid AS CID, r.vn, r.vn as SEQ,
            an_stat.an as AN, pt.pname AS prename,
            pt.fname AS fname, r.doctor as dr, doctor.licenseno as provider,
            pt.lname AS lname,
            pt.birthday AS dob,
            pt.sex AS sex, r.referout_emergency_type_id as EMERGENCY, 
            r.request_text as REQUEST,
            r.pdx AS dx,
            case when r.pmh then r.pmh else opdscreen.pmh end as PH,
            case when r.hpi then r.hpi else opdscreen.hpi end as PI,
            r.treatment_text as PHYSICALEXAM,
            r.pre_diagnosis as DIAGLAST,
            IF((SELECT count(an) as cc from an_stat WHERE an =r.vn) = 1,r.vn,null) as an
        FROM
            referout r
            INNER JOIN patient pt ON pt.hn = r.hn
            left join an_stat on r.vn=an_stat.vn
            left join opdscreen on r.vn=opdscreen.vn
            left join doctor on r.doctor = doctor.code
        WHERE
            ${filterText} and r.vn is not null and r.refer_hospcode!='' and r.refer_hospcode is not null
            and r.refer_hospcode != ?
        ORDER BY
            r.refer_date`;
    const result = await db.raw(sql, [filter, hisHospcode]);
    return result[0];
  }

  async getPerson(db: Knex, columnName, searchText, hospCode = hisHospcode) {
    columnName = columnName == 'hn' ? 'p.hn' : columnName;
    columnName = columnName == 'cid' ? 'p.cid' : columnName;
    columnName = columnName == 'name' ? 'p.fname' : columnName;
    columnName = columnName == 'hid' ? 'h.house_id' : columnName;
    const sql = `
        SELECT  (select hospitalcode from opdconfig) as HOSPCODE
            ,h.house_id HID
            ,p.cid as CID
            ,p.pname as PRENAME
            ,p.fname as NAME
            ,p.fname as FNAME
            ,p.lname as LNAME
            ,p.hn as HN
            ,p.hn as PID
            ,p.sex as SEX
            ,p.birthday as BIRTH,p.birthday as dob
            ,if(p.marrystatus in (1,2,3,4,5,6),p.marrystatus,'9') as MSTATUS
            ,if(person.person_house_position_id=1,'1','2') FSTATUS
            ,CASE WHEN o.occupation IS NULL THEN '000' ELSE o.occupation END AS OCCUPATION_OLD
            ,CASE WHEN o.nhso_code IS NULL THEN '9999' ELSE o.nhso_code END AS OCCUPATION_NEW
            ,CASE WHEN nt0.nhso_code IS NULL THEN '099' ELSE nt0.nhso_code END AS RACE
            ,CASE WHEN nt1.nhso_code IS NULL THEN '099' ELSE nt1.nhso_code END AS NATION
            ,CASE WHEN p.religion IS NULL THEN '01' ELSE p.religion END AS RELIGION
            ,if(e.provis_code is null,'9',e.provis_code) as EDUCATION
            ,p.father_cid as FATHER
            ,p.mother_cid as MOTHER
            ,p.couple_cid COUPLE
            ,(select case 
                when (select person_duty_id from person_village_duty where person_id =p.cid) in ('1','2','4','5') then '1'
                when (select person_duty_id from person_village_duty where person_id =p.cid) in ('6') then '2'
                when (select person_duty_id from person_village_duty where person_id =p.cid) in ('3') then '3'
                when (select person_duty_id from person_village_duty where person_id =p.cid) in ('10') then '4'
                when (select person_duty_id from person_village_duty where person_id =p.cid) in ('7','8','9') then '5'
                else '5' 
            end) VSTATUS
            ,person.movein_date MOVEIN
            ,CASE WHEN person.person_discharge_id IS NULL THEN '9' ELSE person.person_discharge_id END AS DISCHARGE
            ,person.discharge_date DDISCHARGE
            ,person.blood_group as ABOGROUP
            ,p.bloodgroup_rh as RHGROUP
            ,pl.nhso_code LABOR
            ,p.passport_no as PASSPORT
            ,p.type_area as TYPEAREA
            ,p.mobile_phone_number as MOBILE
            ,p.deathday as dead
            ,CASE WHEN p.last_update IS NULL THEN p.last_update ELSE p.last_visit END as D_UPDATE
        from patient as p
            left join person on p.hn=person.patient_hn
            left join house h on person.house_id=h.house_id
            left join occupation o on o.occupation=p.occupation
            left join nationality nt0 on nt0.nationality=p.citizenship
            left join nationality nt1 on nt1.nationality=p.nationality
            left join provis_religion r on r.code=p.religion
            left join education e on e.education=p.educate
            left join person_labor_type pl on person.person_labor_type_id=pl.person_labor_type_id
            where ${columnName} = ?
        `;
    const result = await db.raw(sql, [searchText]);
    return result[0];
  }

  async getAddress(db: Knex, columnName, searchText, hospCode = hisHospcode) {
    //columnName => hn
    const sql = `
            SELECT
                (SELECT	hospitalcode FROM	opdconfig) AS hospcode,
                pt.cid,
                pt.hn, pt.hn as pid,
                IF (p.house_regist_type_id IN (1, 2),'1','2') addresstype,
                CASE WHEN h.census_id IS NULL THEN '' ELSE h.census_id END AS house_id,
                IF(p.house_regist_type_id IN (4),'9',h.house_type_id) housetype,
                h.house_condo_roomno roomno,
                h.house_condo_name condo,
                IF(p.house_regist_type_id IN (4),pt.addrpart,h.address) houseno,
                '' soisub,
                '' soimain,
                IF(p.house_regist_type_id IN (4),pt.road,h.road) road,
                IF(p.house_regist_type_id IN (4),'',v.village_name)  villaname,
                IF(p.house_regist_type_id IN (4),pt.moopart,v.village_moo) village,
                IF(p.house_regist_type_id IN (4),pt.tmbpart,t.tmbpart) tambon,
                IF(p.house_regist_type_id IN (4),pt.amppart,t.amppart) ampur,
                IF(p.house_regist_type_id IN (4),pt.chwpart,t.chwpart) changwat,
                p.last_update D_Update
            FROM
                person p
                LEFT JOIN patient pt ON p.cid = pt.cid
                LEFT JOIN house h ON h.house_id = p.house_id
                LEFT JOIN village v ON v.village_id = h.village_id
                LEFT JOIN thaiaddress t ON t.addressid=v.address_id
                LEFT JOIN person_address pa ON pa.person_id = p.person_id

            where ${columnName} = ?
        `;
    const result = await db.raw(sql, [searchText]);
    return result[0];
  }
  // IS Online's visit search historically uses opdscreen as the source of VN.
  getOpdServiceForIsOnline(db: Knex, columnName: string, searchText: any, dateServ: string | null = null) {
    const columns = { hn: 'opdscreen.hn', visitNo: 'opdscreen.vn', date_serv: 'opdscreen.vstdate' };
    const column = columns[columnName];
    if (!column) throw new Error('Invalid visit search field');

    const query = db('opdscreen')
      .leftJoin('ovst', 'ovst.vn', 'opdscreen.vn')
      .leftJoin('vn_stat', 'vn_stat.vn', 'opdscreen.vn')
      .leftJoin('er_regist', 'er_regist.vn', 'ovst.vn')
      .leftJoin('er_nursing_detail', 'er_nursing_detail.vn', 'opdscreen.vn')
      .leftJoin('ipt', 'ipt.vn', 'opdscreen.vn')
      .leftJoin('referin', 'referin.vn', 'opdscreen.vn')
      .leftJoin('er_emergency_type', 'er_emergency_type.er_emergency_type', 'er_regist.er_emergency_type')
      .leftJoin('accident_place_type', 'accident_place_type.accident_place_type_id', 'er_nursing_detail.accident_place_type_id')
      .leftJoin('accident_transport_type', 'accident_transport_type.accident_transport_type_id', 'er_nursing_detail.accident_transport_type_id')
      .leftJoin('accident_person_type', 'accident_person_type.accident_person_type_id', 'er_nursing_detail.accident_person_type_id')
      .leftJoin('clinic', 'ovst.cur_dep', 'clinic.clinic')
      .select('opdscreen.hn', 'opdscreen.vn as visitno', 'opdscreen.vn as vn', 'opdscreen.vn as seq',
        'opdscreen.vstdate as date', 'opdscreen.vstdate as date_serv',
        'opdscreen.vsttime as time', 'opdscreen.vsttime as time_serv', 'vn_stat.item_money as price',
        'ovst.cur_dep as clinic_local_code', 'clinic.name as clinic_local_name',
        'opdscreen.bps as bp_systolic', 'opdscreen.bpd as bp_diastolic',
        'opdscreen.pulse as pr', 'opdscreen.rr', 'ovst.vstdate as hdate', 'ovst.vsttime as htime',
        'er_nursing_detail.gcs_e', 'er_nursing_detail.gcs_v', 'er_nursing_detail.gcs_m',
        'er_nursing_detail.gcs_e as eye', 'er_nursing_detail.gcs_v as verbal', 'er_nursing_detail.gcs_m as motor',
        'er_nursing_detail.er_accident_type_id as cause', 'accident_place_type.export_code as apoint',
        'accident_transport_type.export_code as injt', 'accident_person_type.export_code as injp',
        'er_nursing_detail.accident_airway_type_id as airway', 'er_nursing_detail.accident_alcohol_type_id as risk1',
        'er_nursing_detail.accident_drug_type_id as risk2', 'er_nursing_detail.accident_belt_type_id as risk3',
        'er_nursing_detail.accident_helmet_type_id as risk4', 'er_nursing_detail.accident_bleed_type_id as blood',
        'er_nursing_detail.accident_splint_type_id as splintc', 'er_nursing_detail.accident_splint_type_id as splint',
        'er_nursing_detail.accident_fluid_type_id as iv', 'er_nursing_detail.accident_type_1 as br1',
        'er_nursing_detail.accident_type_2 as br2', 'er_nursing_detail.accident_type_3 as tinj',
        'er_nursing_detail.accident_type_4 as ais1', 'er_nursing_detail.accident_type_5 as ais2',
        'er_regist.finish_time as disc_date_er', 'er_emergency_type.export_code as cause_t',
        'ipt.ward as wardcode', 'referin.refer_hospcode as htohosp');

    if (Array.isArray(searchText)) query.whereIn(column, searchText);
    else query.where(column, searchText);
    if (dateServ && column !== 'opdscreen.vstdate') query.where('opdscreen.vstdate', dateServ);
    return query;
  }
  async getService(db: Knex, columnName: string, searchText: any, dateServ: any = null, hospCode = hisHospcode) {
    // 1. Mapping Column Name (Sanitize input)
    const colMap = {
      'visitNo': 'os.vn',
      'vn': 'os.vn',
      'seq_id': 'os.seq_id',
      'hn': 'o.hn',
      'date_serv': 'o.vstdate'
    };
    // ถ้าไม่เจอใน map ให้ใช้ค่าเดิม (แต่ควรระวัง SQL Injection หาก columnName มาจาก User โดยตรง)
    const targetCol = colMap[columnName] || columnName;

    // 2. ตรวจสอบ Driver
    const driver = db.client.driverName; // 'mysql', 'pg', 'mssql'

    // --- Helper Functions ---

    // จัดการวันที่ (Date)
    const sqlDate = (field) => {
      // Logic เช็คค่าว่างแบบครอบจักรวาล
      const nullCheck = (driver === 'mysql' || driver === 'mysql2')
        ? `(${field} IS NULL OR ${field} = '' OR CAST(${field} AS CHAR) LIKE '0000-00-00%')`
        : `(${field} IS NULL)`; // PG/MSSQL เป็น Date แท้ ไม่ต้องเช็ค string 0000-00-00

      if (driver === 'pg') return `CASE WHEN ${nullCheck} THEN '' ELSE TO_CHAR(${field}, 'YYYY-MM-DD') END`;
      if (driver === 'mssql') return `CASE WHEN ${nullCheck} THEN '' ELSE FORMAT(${field}, 'yyyy-MM-dd') END`;
      return `CASE WHEN ${nullCheck} THEN '' ELSE DATE_FORMAT(${field}, '%Y-%m-%d') END`;
    };

    // จัดการเวลา (Time) -> Output format: HHmmss (เช่น 103000)
    const sqlTime = (field) => {
      const nullCheck = (driver === 'mysql' || driver === 'mysql2')
        ? `(${field} IS NULL OR ${field} = '')`
        : `(${field} IS NULL)`;

      if (driver === 'pg') return `CASE WHEN ${nullCheck} THEN '' ELSE TO_CHAR(${field}, 'HH24:MI:SS') END`;
      if (driver === 'mssql') return `CASE WHEN ${nullCheck} THEN '' ELSE FORMAT(${field}, 'HH:mm:ss') END`;
      return `CASE WHEN ${nullCheck} THEN '' ELSE TIME_FORMAT(${field}, '%H:%i:%s') END`;
    };

    // จัดการตัวเลข (Number) -> Output เป็น String ทศนิยมตามกำหนด ไม่เอา comma (REPLACE logic เดิม)
    const sqlNum = (field, decimal = 0) => {
      if (driver === 'pg' || driver === 'postgres' || driver === 'postgresql') {
        return `COALESCE(CAST(ROUND(CAST(${field} AS NUMERIC), ${decimal}) AS TEXT), '0')`;
      } else if (driver === 'mssql' || driver === 'sqlserver') {
        // MSSQL ใช้ STR หรือ CAST
        return `COALESCE(CAST(CAST(${field} AS DECIMAL(18, ${decimal})) AS VARCHAR), '0')`;
      } else {
        // MySQL ใช้ FORMAT แล้วลบ comma ออก
        return `CASE WHEN ${field} IS NOT NULL THEN REPLACE(FORMAT(${field}, ${decimal}), ',', '') ELSE '0' END`;
      }
      // PG/MSSQL ใช้การ CAST เป็น Numeric/Decimal แล้วแปลงเป็น Text
      // CAST(ROUND(col, 2) as DECIMAL(18,2))
    };

    // จัดการ DateTime Update
    const sqlDateTime = (dateField, timeField) => {
      // Logic รวม Date+Time แล้ว Format
      // เพื่อความง่ายและรองรับทุก DB: ใช้ Concat String เอา แล้วค่อย format (หรือส่งค่าดิบไปจัดการที่ APP ก็ได้)
      // แต่เพื่อให้ตรงกับ format เดิม '%Y-%m-%d %H:%i:%s'
      if (driver === 'pg' || driver === 'postgres' || driver === 'postgresql') return `TO_CHAR(CONCAT(${dateField}, ' ', ${timeField})::TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')`;
      if (driver === 'mssql' || driver === 'sqlserver') return `FORMAT(CAST(CONCAT(${dateField}, ' ', ${timeField}) AS DATETIME), 'yyyy-MM-dd HH:mm:ss')`;
      return `DATE_FORMAT(CONCAT(${dateField}, ' ', ${timeField}), '%Y-%m-%d %H:%i:%s')`;
    };

    let query = db('ovst as o')
      .leftJoin('person as p', 'o.hn', 'p.patient_hn')
      .leftJoin('vn_stat as vn', function () {
        this.on('o.vn', '=', 'vn.vn')
          .andOn('vn.hn', '=', 'p.patient_hn');
      })
      .leftJoin('ipt as i', 'i.vn', 'o.vn')
      .leftJoin('opdscreen as s', function () {
        this.on('o.vn', '=', 's.vn')
          .andOn('o.hn', '=', 's.hn');
      })
      .leftJoin('pttype as p2', 'p2.pttype', 'vn.pttype')
      .leftJoin('village as v', 'v.village_id', 'p.village_id')
      .leftJoin('patient as pt', 'pt.hn', 'o.hn')
      .leftJoin('ovst_seq as os', 'os.vn', 'o.vn')
      .leftJoin('doctor', 'o.doctor', 'doctor.code')
      .leftJoin('er_nursing_detail as er', 'er.vn', 'o.vn')
      .leftJoin(`spclty`, 'o.spclty', 'spclty.spclty')
      .leftJoin(`clinic`, 'o.cur_dep', 'clinic.clinic')
      .leftJoin(`clinic as clinic2`, 'o.main_dep', 'clinic.clinic')
      .leftJoin(`er_regist`, 'er_regist.vn', 'o.vn')
      .leftJoin(`er_emergency_type`, `er_emergency_type.er_emergency_type`, `er_regist.er_emergency_type`)
      .leftJoin(`accident_transport_type`, 'er.accident_transport_type_id', 'accident_transport_type.accident_transport_type_id')
      .leftJoin('ovstost', 'ovstost.ovstost', 'o.ovstost');

    if (Array.isArray(searchText)) {
      query.whereRaw(`${targetCol} IN (${searchText.map(() => '?').join(',')})`, searchText);
    } else {
      query.whereRaw(`${targetCol} = ?`, [searchText]);
    }
    if (dateServ && targetCol !== 'o.vstdate') {
      query.where('o.vstdate', dateServ);
    }
    return query.select([
      db.raw('? as "HOSPCODE"', [hospCode]),
      'p.cid as CID', 'p.pname as PRENAME', 'p.fname as FNAME', 'p.lname as LNAME',
      'o.hn as HN', 'o.hn as PID', 'p.sex as SEX', 'p.birthdate as DOB',
      'os.seq_id', 'o.vn', 'o.vn as SEQ', 'o.cur_dep as clinic_local_code',
      'clinic.name as clinic_local_name', 'spclty.provis_code as clinic_code',
      'spclty.name as clinic_name',
      'o.main_dep as clinic_local_code2', 'clinic2.name as clinic_local_name2',
      db.raw(`${sqlDate('o.vstdate')} as "DATE_SERV"`),
      db.raw(`${sqlTime('o.vsttime')} as "TIME_SERV"`),
      db.raw(`CASE WHEN v.village_moo <> '0' THEN '1' ELSE '2' END as "LOCATION"`),
      db.raw(`CASE o.visit_type WHEN 'i' THEN '1' WHEN 'o' THEN '2' ELSE '1' END as "INTIME"`),
      db.raw(`COALESCE(NULLIF(p2.pttype_std_code, ''), '9100') as "INSTYPE"`),
      'o.hospmain as MAIN',
      db.raw(`CASE o.pt_subtype WHEN '7' THEN '2' WHEN '9' THEN '3' WHEN '10' THEN '4' ELSE '1' END as "TYPEIN"`),
      db.raw('COALESCE(o.rfrolct, i.rfrolct) as "REFEROUTHOSP"'),
      db.raw('COALESCE(o.rfrocs, i.rfrocs) as "CAUSEOUT"'),
      's.waist', 's.cc', 's.pe', 's.pmh as ph', 's.hpi as pi',
      // Nurse Note: ใช้ CONCAT (PG/MSSQL/MySQL รองรับ) แต่ต้องระวัง NULL ทำให้ string หายในบาง DB
      // ใช้ COALESCE ดัก NULL ไว้ก่อนเพื่อความปลอดภัย
      db.raw(`CONCAT('CC:', COALESCE(s.cc,''), ' HPI:', COALESCE(s.hpi,''), ' PMH:', COALESCE(s.pmh,'')) as nurse_note`),
      db.raw(`CASE WHEN o.pt_subtype IN ('0', '1') THEN '1' ELSE '2' END as "SERVPLACE"`),
      db.raw(`${sqlNum('s.temperature', 1)} as "BTEMP"`),
      db.raw(`${sqlNum('s.bps', 0)} as "SBP"`),
      db.raw(`${sqlNum('s.bpd', 0)} as "DBP"`),
      db.raw(`${sqlNum('s.pulse', 0)} as "PR"`),
      db.raw(`${sqlNum('s.rr', 0)} as "RR"`),
      's.o2sat', 's.bw as weight', 's.height', 's.bmi',
      'er.gcs_e', 'er.gcs_v', 'er.gcs_m',
      'er.pupil_l as pupil_left',
      'er.pupil_r as pupil_right',
      'er_regist.er_emergency_level_id as triage_level',
      db.raw(`CASE 
                  WHEN (o.ovstost >= '01' AND o.ovstost <= '14') THEN '2' 
                  WHEN o.ovstost IN ('98', '99', '61', '62', '63', '00') THEN '1' 
                  WHEN o.ovstost = '54' THEN '3' 
                  WHEN o.ovstost = '52' THEN '4' 
                  WHEN o.ovstost IN ('57', '58') THEN '7' 
                  ELSE 'N' 
              END as TYPEOUT`),
      'o.ovstost as result_code_local',
      'ovstost.export_code as type_out', 'o.doctor as dr',
      'doctor.licenseno as provider',
      db.raw(`${sqlNum('vn.inc01 + vn.inc12', 2)} as COST`),
      db.raw(`${sqlNum('vn.item_money', 2)} as PRICE`),
      db.raw(`${sqlNum('vn.paid_money', 2)} as PAYPRICE`),
      db.raw(`${sqlNum('vn.rcpt_money', 2)} as ACTUALPAY`),
      db.raw(`${sqlDateTime('o.vstdate', 'o.vsttime')} as D_UPDATE`),
      'vn.hospsub as hsub',
      'er.er_accident_type_id as cause',
      'accident_transport_type.export_code as injt',
      'er.accident_person_type_id as injp',
      'er.accident_airway_type_id as airway',
      'er.accident_alcohol_type_id as risk1',
      'er.accident_drug_type_id as risk2',
      'er.accident_belt_type_id as risk3',
      'er.accident_helmet_type_id as risk4',
      'er.accident_bleed_type_id as blood',
      'er.accident_splint_type_id as splintc',
      'er.accident_fluid_type_id as iv',
      'er.accident_type_1 as br1',
      'er.accident_type_2 as br2',
      'er.accident_type_3 as tinj',
      'er.accident_type_4 as ais1',
      'er.accident_type_5 as ais2',
      'er.accident_place_type_id as apoint',
      'er.accident_place as apointname',
      'er_regist.finish_time as disc_date_er',
      'er_regist.leave_datetime as er_leave_datetime',
      'er_emergency_type.export_code as cause_t'
    ]);
  }

  async getService_old(db: Knex, columnName: string, searchText: any, dateServ: string | null = null, hospCode = hisHospcode) {
    // 1. Mapping Column Name (Sanitize input)
    const colMap = {
      'visitNo': 'os.vn',
      'vn': 'os.vn',
      'seq_id': 'os.seq_id',
      'hn': 'o.hn',
      'date_serv': 'o.vstdate'
    };
    // ถ้าไม่เจอใน map ให้ใช้ค่าเดิม (แต่ควรระวัง SQL Injection หาก columnName มาจาก User โดยตรง)
    const targetCol = colMap[columnName] || columnName;

    // 2. ตรวจสอบ Driver
    const driver = db.client.driverName; // 'mysql', 'pg', 'mssql'

    // --- Helper Functions ---

    // จัดการวันที่ (Date)
    const sqlDate = (field) => {
      // Logic เช็คค่าว่างแบบครอบจักรวาล
      const nullCheck = (driver === 'mysql' || driver === 'mysql2')
        ? `(${field} IS NULL OR ${field} = '' OR CAST(${field} AS CHAR) LIKE '0000-00-00%')`
        : `(${field} IS NULL)`; // PG/MSSQL เป็น Date แท้ ไม่ต้องเช็ค string 0000-00-00

      if (driver === 'pg') return `CASE WHEN ${nullCheck} THEN '' ELSE TO_CHAR(${field}, 'YYYY-MM-DD') END`;
      if (driver === 'mssql') return `CASE WHEN ${nullCheck} THEN '' ELSE FORMAT(${field}, 'yyyy-MM-dd') END`;
      return `CASE WHEN ${nullCheck} THEN '' ELSE DATE_FORMAT(${field}, '%Y-%m-%d') END`;
    };

    // จัดการเวลา (Time) -> Output format: HHmmss (เช่น 103000)
    const sqlTime = (field) => {
      const nullCheck = (driver === 'mysql' || driver === 'mysql2')
        ? `(${field} IS NULL OR ${field} = '')`
        : `(${field} IS NULL)`;

      if (driver === 'pg') return `CASE WHEN ${nullCheck} THEN '' ELSE TO_CHAR(${field}, 'HH24:MI:SS') END`;
      if (driver === 'mssql') return `CASE WHEN ${nullCheck} THEN '' ELSE FORMAT(${field}, 'HH:mm:ss') END`;
      return `CASE WHEN ${nullCheck} THEN '' ELSE TIME_FORMAT(${field}, '%H:%i:%s') END`;
    };

    // จัดการตัวเลข (Number) -> Output เป็น String ทศนิยมตามกำหนด ไม่เอา comma (REPLACE logic เดิม)
    const sqlNum = (field, decimal = 0) => {
      if (driver === 'pg' || driver === 'postgres' || driver === 'postgresql') {
        return `COALESCE(CAST(ROUND(CAST(${field} AS NUMERIC), ${decimal}) AS TEXT), '0')`;
      } else if (driver === 'mssql' || driver === 'sqlserver') {
        // MSSQL ใช้ STR หรือ CAST
        return `COALESCE(CAST(CAST(${field} AS DECIMAL(18, ${decimal})) AS VARCHAR), '0')`;
      } else {
        // MySQL ใช้ FORMAT แล้วลบ comma ออก
        return `CASE WHEN ${field} IS NOT NULL THEN REPLACE(FORMAT(${field}, ${decimal}), ',', '') ELSE '0' END`;
      }
      // PG/MSSQL ใช้การ CAST เป็น Numeric/Decimal แล้วแปลงเป็น Text
      // CAST(ROUND(col, 2) as DECIMAL(18,2))
    };

    // จัดการ DateTime Update
    const sqlDateTime = (dateField, timeField) => {
      // Logic รวม Date+Time แล้ว Format
      // เพื่อความง่ายและรองรับทุก DB: ใช้ Concat String เอา แล้วค่อย format (หรือส่งค่าดิบไปจัดการที่ APP ก็ได้)
      // แต่เพื่อให้ตรงกับ format เดิม '%Y-%m-%d %H:%i:%s'
      if (driver === 'pg' || driver === 'postgres' || driver === 'postgresql') return `TO_CHAR(CONCAT(${dateField}, ' ', ${timeField})::TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')`;
      if (driver === 'mssql' || driver === 'sqlserver') return `FORMAT(CAST(CONCAT(${dateField}, ' ', ${timeField}) AS DATETIME), 'yyyy-MM-dd HH:mm:ss')`;
      return `DATE_FORMAT(CONCAT(${dateField}, ' ', ${timeField}), '%Y-%m-%d %H:%i:%s')`;
    };

    let query = db('ovst as o')
      .leftJoin('person as p', 'o.hn', 'p.patient_hn')
      .leftJoin('vn_stat as vn', function () {
        this.on('o.vn', '=', 'vn.vn')
          .andOn('vn.hn', '=', 'p.patient_hn');
      })
      .leftJoin('ipt as i', 'i.vn', 'o.vn')
      .leftJoin('opdscreen as s', function () {
        this.on('o.vn', '=', 's.vn')
          .andOn('o.hn', '=', 's.hn');
      })
      .leftJoin('pttype as p2', 'p2.pttype', 'vn.pttype')
      .leftJoin('village as v', 'v.village_id', 'p.village_id')
      .leftJoin('patient as pt', 'pt.hn', 'o.hn')
      .leftJoin('ovst_seq as os', 'os.vn', 'o.vn')
      .leftJoin('doctor', 'o.doctor', 'doctor.code')
      .leftJoin('er_nursing_detail as er', 'er.vn', 'o.vn')
      .leftJoin(`spclty`, 'o.spclty', 'spclty.spclty')
      .leftJoin(`clinic`, 'o.cur_dep', 'clinic.clinic')
      .leftJoin(`er_regist`, 'er_regist.vn', 'o.vn')
      .leftJoin(`er_emergency_type`, `er_emergency_type.er_emergency_type`, `er_regist.er_emergency_type`)
      .leftJoin(`accident_transport_type`, 'er.accident_transport_type_id', 'accident_transport_type.accident_transport_type_id');

    if (Array.isArray(searchText)) {
      query.whereRaw(`${targetCol} IN (${searchText.map(() => '?').join(',')})`, searchText);
    } else {
      query.whereRaw(`${targetCol} = ?`, [searchText]);
    }
    if (dateServ && targetCol !== 'o.vstdate') {
      query.where('o.vstdate', dateServ);
    }
    return query.select([
      db.raw('? as "HOSPCODE"', [hospCode]),
      'p.cid as CID', 'p.pname as PRENAME', 'p.fname as FNAME', 'p.lname as LNAME',
      'o.hn as HN', 'o.hn as PID', 'p.sex as SEX', 'p.birthdate as DOB',
      'os.seq_id', 'o.vn', 'o.vn as SEQ', 'o.cur_dep as clinic_local_code',
      'clinic.name as clinic_local_name', 'spclty.provis_code as clinic_code',
      'spclty.name as clinic_name',
      db.raw(`${sqlDate('o.vstdate')} as "DATE_SERV"`),
      db.raw(`${sqlTime('o.vsttime')} as "TIME_SERV"`),
      db.raw(`CASE WHEN v.village_moo <> '0' THEN '1' ELSE '2' END as "LOCATION"`),
      db.raw(`CASE o.visit_type WHEN 'i' THEN '1' WHEN 'o' THEN '2' ELSE '1' END as "INTIME"`),
      db.raw(`COALESCE(NULLIF(p2.pttype_std_code, ''), '9100') as "INSTYPE"`),
      'o.hospmain as MAIN',
      db.raw(`CASE o.pt_subtype WHEN '7' THEN '2' WHEN '9' THEN '3' WHEN '10' THEN '4' ELSE '1' END as "TYPEIN"`),
      db.raw('COALESCE(o.rfrolct, i.rfrolct) as "REFEROUTHOSP"'),
      db.raw('COALESCE(o.rfrocs, i.rfrocs) as "CAUSEOUT"'),
      's.waist', 's.cc', 's.pe', 's.pmh as ph', 's.hpi as pi',
      // Nurse Note: ใช้ CONCAT (PG/MSSQL/MySQL รองรับ) แต่ต้องระวัง NULL ทำให้ string หายในบาง DB
      // ใช้ COALESCE ดัก NULL ไว้ก่อนเพื่อความปลอดภัย
      db.raw(`CONCAT('CC:', COALESCE(s.cc,''), ' HPI:', COALESCE(s.hpi,''), ' PMH:', COALESCE(s.pmh,'')) as nurse_note`),
      db.raw(`CASE WHEN o.pt_subtype IN ('0', '1') THEN '1' ELSE '2' END as "SERVPLACE"`),
      db.raw(`${sqlNum('s.temperature', 1)} as "BTEMP"`),
      db.raw(`${sqlNum('s.bps', 0)} as "SBP"`),
      db.raw(`${sqlNum('s.bpd', 0)} as "DBP"`),
      db.raw(`${sqlNum('s.pulse', 0)} as "PR"`),
      db.raw(`${sqlNum('s.rr', 0)} as "RR"`),
      's.o2sat', 's.bw as weight', 's.height', 's.bmi',
      'er.gcs_e', 'er.gcs_v', 'er.gcs_m',
      'er.pupil_l as pupil_left',
      'er.pupil_r as pupil_right',
      db.raw(`CASE 
                  WHEN (o.ovstost >= '01' AND o.ovstost <= '14') THEN '2' 
                  WHEN o.ovstost IN ('98', '99', '61', '62', '63', '00') THEN '1' 
                  WHEN o.ovstost = '54' THEN '3' 
                  WHEN o.ovstost = '52' THEN '4' 
                  ELSE '7' 
              END as TYPEOUT`),
      'o.doctor as dr',
      'doctor.licenseno as provider',
      db.raw(`${sqlNum('vn.inc01 + vn.inc12', 2)} as COST`),
      db.raw(`${sqlNum('vn.item_money', 2)} as PRICE`),
      db.raw(`${sqlNum('vn.paid_money', 2)} as PAYPRICE`),
      db.raw(`${sqlNum('vn.rcpt_money', 2)} as ACTUALPAY`),
      db.raw(`${sqlDateTime('o.vstdate', 'o.vsttime')} as D_UPDATE`),
      'vn.hospsub as hsub',
      'er.er_accident_type_id as cause',
      'accident_transport_type.export_code as injt',
      'er.accident_person_type_id as injp',
      'er.accident_airway_type_id as airway',
      'er.accident_alcohol_type_id as risk1',
      'er.accident_drug_type_id as risk2',
      'er.accident_belt_type_id as risk3',
      'er.accident_helmet_type_id as risk4',
      'er.accident_bleed_type_id as blood',
      'er.accident_splint_type_id as splintc',
      'er.accident_fluid_type_id as iv',
      'er.accident_type_1 as br1',
      'er.accident_type_2 as br2',
      'er.accident_type_3 as tinj',
      'er.accident_type_4 as ais1',
      'er.accident_type_5 as ais2',
      'er.accident_place_type_id as apoint',
      'er.accident_place as apointname'
    ]);
  }

  async getDiagnosisOpd(db: Knex, visitNo: any, hospCode = hisHospcode) {
    if (!visitNo) {
      throw new Error('Missing visitNo parameter');
    }
    let query = db('ovst as o')
      .leftJoin('ovst_seq as q', 'q.vn', 'o.vn')
      .leftJoin('ovstdiag as odx', 'odx.vn', 'o.vn')
      .leftJoin('patient as pt', 'pt.hn', 'o.hn')
      .leftJoin('person as p', 'p.patient_hn', 'pt.hn')
      .leftJoin('spclty as s', 's.spclty', 'o.spclty')
      .leftJoin('doctor as d', 'd.code', 'o.doctor')
      .select(db.raw('(SELECT hospitalcode FROM opdconfig) AS HOSPCODE'),
        'pt.cid as CID',
        'o.hn as PID',
        'o.hn',
        'q.seq_id', 'q.vn as SEQ', 'q.vn as VN',
        'o.vstdate as DATE_SERV',
        db.raw(`CASE WHEN odx.diagtype IS NULL THEN '' ELSE odx.diagtype END AS DIAGTYPE`),
        'odx.icd10 as DIAGCODE',
        db.raw(`CASE WHEN s.provis_code IS NULL THEN '' ELSE s.provis_code END AS CLINIC`),
        'd.CODE as PROVIDER',
        'q.update_datetime as D_UPDATE'
      )
      ;
    if (Array.isArray(visitNo)) {
      query.whereIn('o.vn', visitNo);
    } else {
      query.where('o.vn', visitNo);
    }
    return await query.whereRaw('odx.icd10 REGEXP ?', ['[A-Z]']);
    // const sql = `
    //         SELECT
    //             (
    //                 SELECT
    //                     hospitalcode
    //                 FROM
    //                     opdconfig
    //             ) AS HOSPCODE,
    //             pt.cid CID,
    //             o.hn PID,
    //             o.hn,
    //             q.seq_id, q.vn SEQ, q.vn as VN,
    //             o.vstdate DATE_SERV,
    //             CASE WHEN odx.diagtype IS NULL THEN '' ELSE odx.diagtype END AS DIAGTYPE,
    //             odx.icd10 DIAGCODE,
    //             CASE WHEN s.provis_code IS NULL THEN '' ELSE s.provis_code END AS CLINIC,
    //             d.CODE PROVIDER,
    //             q.update_datetime D_UPDATE
    //         FROM
    //             ovst o
    //         LEFT JOIN ovst_seq q ON q.vn = o.vn
    //         LEFT JOIN ovstdiag odx ON odx.vn = o.vn
    //         LEFT JOIN patient pt ON pt.hn = o.hn
    //         LEFT JOIN person p ON p.patient_hn = pt.hn
    //         LEFT JOIN spclty s ON s.spclty = o.spclty
    //         LEFT JOIN doctor d ON d. CODE = o.doctor
    //         WHERE
    //             AND odx.icd10 REGEXP '[A-Z]'               
    //         `;
    // const result = await db.raw(sql, [visitNo]);
    // return result[0];
  }
  async getDiagnosisOpdAccident(db: Knex, dateStart: any, dateEnd: any, hospCode = hisHospcode) {
    if (dateStart & dateEnd) {
      return db('ovstdiag as dx')
        .whereBetween('vstdate', [dateStart, dateEnd])
        .whereRaw(`left(icd10,1) in ('V','W','X','Y')`)
        .limit(maxLimit);
    } else {
      throw new Error('Invalid parameters');
    }
  }
  async getDiagnosisOpdVWXY(db: Knex, date: any) {
    const subquery = db('ovstdiag as dx2')
      .select('vn')
      .where('dx2.vstdate', date)
      .where(function () {
        this.where('dx2.icd10', 'like', 'V%')
          .orWhere('dx2.icd10', 'like', 'W%')
          .orWhere('dx2.icd10', 'like', 'X%')
          .orWhere('dx2.icd10', 'like', 'Y%');
      });

    const query = db('ovstdiag as dx')
      .select('hn', 'vn',
        db.raw('vn as visitno'),
        db.raw('dx.vstdate as date'),
        db.raw('icd10 as diagcode'),
        db.raw('icd.name as diag_name'),
        db.raw('dx.diagtype as diag_type'),
        db.raw('doctor as dr'),
        db.raw('dx.episode'),
        db.raw(`? as codeset`, ['IT']),
        db.raw('update_datetime as d_update')
      )
      .leftJoin('icd10_sss as icd', 'dx.icd10', 'icd.code')
      .whereIn('vn', subquery)
      .where(function () {
        // เปลี่ยนจาก whereLike เป็น where + 'like'
        this.where('dx.icd10', 'like', 'S%')
          .orWhere('dx.icd10', 'like', 'T%')
          .orWhere('dx.icd10', 'like', 'V%')
          .orWhere('dx.icd10', 'like', 'W%')
          .orWhere('dx.icd10', 'like', 'X%')
          .orWhere('dx.icd10', 'like', 'Y%');
      });

    return await query.orderBy(['dx.vn', 'diagtype', 'update_datetime'])
      .limit(maxLimit);
  }

  async getDiagnosisSepsisOpd(db: Knex, dateStart: any, dateEnd: any) {
    let sql = `SELECT hn, vn AS visitno, dx.vstdate as date, icd10 AS diagcode
                , icd.name AS diag_name
                , dx.diagtype AS diag_type, doctor AS dr
                , dx.episode
                , "IT" as codeset, update_datetime as d_update
            FROM ovstdiag as dx
                LEFT JOIN icd10_sss as icd ON dx.icd10 = icd.code
            WHERE vn IN (
                SELECT vn FROM ovstdiag as dx
                WHERE dx.vstdate BETWEEN ? AND ? AND (LEFT(icd10,4) IN ('R651','R572') OR LEFT(diag,3) IN ('A40','A41')) GROUP BY dx.vn)
            ORDER BY dx.vn, diagtype, update_datetime LIMIT `+ maxLimit;

    const result = await db.raw(sql, [dateStart, dateEnd]);
    return result[0];
  }
  async getDiagnosisSepsisIpd(db: Knex, dateStart: any, dateEnd: any) {
    let sql = `SELECT ipt.hn, ipt.vn AS visitno, dx.an, ipt.dchdate as date
                , dx.icd10 AS diagcode
                , icd.name AS diag_name
                , dx.diagtype AS diag_type, dx.doctor AS dr
                , patient.pname AS patient_prename
                , patient.fname AS patient_fname
                , patient.lname AS patient_lname
                , ipt.ward as wardcode, ward.name as wardname
                , "IT" as codeset, dx.entry_datetime as d_update
            FROM iptdiag as dx
                LEFT JOIN icd10_sss as icd ON dx.icd10 = icd.code
                LEFT JOIN ipt on dx.an=ipt.an
                LEFT JOIN patient on ipt.hn=patient.hn
                LEFT JOIN ward on ipt.ward=ward.ward
                WHERE dx.an IN (
                SELECT dx.an FROM iptdiag as dx LEFT JOIN ipt on dx.an=ipt.an
                WHERE ipt.dchdate BETWEEN ? AND ? AND (LEFT(icd10,4) IN ('R651','R572') OR LEFT(diag,3) IN ('A40','A41')) GROUP BY dx.an)
            ORDER BY dx.an, diagtype, ipt.update_datetime LIMIT `+ maxLimit;

    // return db('iptdiag as dx')
    //         .leftJoin('icd10_sss as icd','dx.icd10','icd.code')
    //         .leftJoin('ipt','dx.an','ipt.an')
    //         .select()
    const result = await db.raw(sql, [dateStart, dateEnd]);
    return result[0];
  }

  async getProcedureOpd(db: Knex, visitNo, hospCode = hisHospcode) {
    const sql = `
            select 
                (select hospitalcode from opdconfig) as hospcode,
                pt.hn as pid,
                os.seq_id, os.vn as seq, os.vn,
                if(o.vstdate is null or trim(o.vstdate)='' or o.vstdate like '0000-00-00%','',date_format(o.vstdate,'%Y-%m-%d')) as date_serv,
                sp.provis_code as clinic,
                h3.icd10tm as procedcode,
                if(h2 .service_price  is not null and trim(h2 .service_price )<>'', replace(format(h2 .service_price ,2),',',''), format(0,2)) as  serviceprice,
                h1.health_med_doctor_id as provider,
                if(
                    concat(o.vstdate,' ',o.vsttime) is null 
                        or trim(concat(o.vstdate,' ',o.vsttime))='' 
                        or concat(o.vstdate,' ',o.vsttime)  like '0000-00-00%',
                    '',
                    date_format(concat(o.vstdate,' ',o.vsttime) ,'%Y-%m-%d %H:%i:%s')
                ) as d_update
            from 
                health_med_service h1 
                left outer join health_med_service_operation h2 on h2.health_med_service_id = h1.health_med_service_id 
                left outer join health_med_operation_item h3 on h3.health_med_operation_item_id = h2.health_med_operation_item_id 
                left outer join health_med_organ g1 on g1.health_med_organ_id = h2.health_med_organ_id 
                left outer join health_med_operation_type t1 on t1.health_med_operation_type_id = h2.health_med_operation_type_id 
                left outer join ovst o on o.vn = h1.vn and h1.hn=o.hn
                left outer join vn_stat v on v.vn = h1.vn and h1.hn=v.hn
                left outer join person p on p.patient_hn=o.hn
                left outer join spclty sp on sp.spclty = o.spclty
                left join patient pt on pt.hn = o.hn
                left join ovst_seq os on os.vn = o.vn 
            where 
                h3.icd10tm  is not null  
                and v.cid is not null 
                and v.cid <>''
                and os.vn = ?
                
            union all
                
            select distinct
                (select hospitalcode from opdconfig) as hospcode,
                pt.hn as pid,
                os.seq_id, os.vn as seq, os.vn,
                if(o.vstdate is null or trim(o.vstdate)='' or o.vstdate like '0000-00-00%','',date_format(o.vstdate,'%Y-%m-%d')) as date_serv,
                sp.provis_code as clinic,
                if(e.icd10tm is null or e.icd10tm = '',e.icd9cm,e.icd10tm) as procedcode,
                if(e.price is not null and trim(e.price )<>'', replace(format(e.price ,2),',',''), format(0,2)) as  serviceprice,
                r.doctor as provider,
                if(
                    concat(o.vstdate,' ',o.vsttime) is null 
                        or trim(concat(o.vstdate,' ',o.vsttime))='' 
                        or concat(o.vstdate,' ',o.vsttime) like '0000-00-00%',
                    '',
                    date_format(concat(o.vstdate,' ',o.vsttime) ,'%Y-%m-%d %H:%i:%s')
                ) as d_update
            from 
                er_regist_oper r 
                left outer join er_oper_code e on e.er_oper_code=r.er_oper_code
                left outer join vn_stat v on v.vn=r.vn 
                left outer join ovst o on o.vn=r.vn
                left outer join person p on p.patient_hn=o.hn
                left outer join spclty sp on sp.spclty = o.spclty 
                left join patient pt on pt.hn = o.hn
                left join ovst_seq os on os.vn = o.vn 
            where 
                e.icd9cm <>'' 
                and v.cid is not null 
                and v.cid <>''
                and os.vn = ?
                
            union all
                
            select distinct
                (select hospitalcode from opdconfig) as hospcode,
                pt.hn as pid,
                os.seq_id, os.vn as seq, os.vn,
                if(r.vstdate is null or trim(r.vstdate)='' or r.vstdate like '0000-00-00%','',date_format(r.vstdate,'%Y-%m-%d')) as date_serv,
                sp.provis_code as clinic, 
                if(e.icd10tm_operation_code is null or e.icd10tm_operation_code= '',e.icd9cm,e.icd10tm_operation_code) as procedcode,
                if( r.fee  is not null and trim( r.fee )<>'', replace(format( r.fee ,2),',',''), format(0,2)) as  serviceprice,
                r.doctor as provider,
                if(
                    concat(o.vstdate,' ',o.vsttime) is null 
                        or trim(concat(o.vstdate,' ',o.vsttime))='' 
                        or concat(o.vstdate,' ',o.vsttime) like '0000-00-00%',
                    '',
                    date_format(concat(o.vstdate,' ',o.vsttime),'%Y-%m-%d %H:%i:%s')
                ) as d_update
            from 
                dtmain r 
                left outer join person p on p.patient_hn=r.hn
                left outer join dttm e on e.icd9cm=r.icd9
                left outer join vn_stat v on v.vn=r.vn and v.hn=r.hn
                left outer join ovst o on o.vn=r.vn and o.hn=r.hn
                left outer join spclty sp on sp.spclty = o.spclty 
                left join patient pt on pt.hn = o.hn
                left join ovst_seq os on os.vn = o.vn 
            where 
                v.cid is not null 
                and v.cid <>'' 
                and e.icd10tm_operation_code is not null
                and os.vn = ?
            `;
    const result = await db.raw(sql, [visitNo, visitNo, visitNo]);
    return result[0];
  }

  async getChargeOpd(db: Knex, visitNo, hospCode = hisHospcode) {
    // ifnull(right(concat('00000000', p.person_id), ${hn_len}),pt.hn) as pid2,
    const sql = `select
                (select hospitalcode from opdconfig) as hospcode,
                pt.hn as pid,
                os.seq_id, os.vn as seq, os.vn,
                if(
                    concat(ovst.vstdate) is null 
                        or trim(concat(ovst.vstdate)) = '' 
                        or concat(ovst.vstdate) like '0000-00-00%',
                    '',
                    date_format(concat(ovst.vstdate),'%Y-%m-%d')
                ) as date_serv,
                if (sp.provis_code is null or sp.provis_code ='' ,'00100',sp.provis_code ) as clinic,
                o.income as chargeitem,
                if(d.charge_list_id is null or d.charge_list_id ='' ,'0000000',right(concat('00000000',d.charge_list_id), 6)) as chargelist,
                o.qty as quantity,
                if (p2.pttype_std_code is null or p2.pttype_std_code ='' ,'9100',p2.pttype_std_code) as instype,
                format(o.cost,2) as cost,
                format(o.sum_price,2) as price,
                '0.00' as payprice,
                if(
                    concat(ovst.vstdate,' ',ovst.cur_dep_time) is null 
                        or trim(concat(ovst.vstdate,' ',ovst.cur_dep_time))='' 
                        or concat(ovst.vstdate,' ',ovst.cur_dep_time) like '0000-00-00%',
                    '',
                    date_format(concat(ovst.vstdate,' ',ovst.cur_dep_time),'%Y-%m-%d %H:%i:%s')
                ) as d_update
                
            from 
                opitemrece o  
                left join ovst on o.vn=ovst.vn
                left join person p on o.hn=p.patient_hn
                left join spclty sp on sp.spclty=ovst.spclty
                left join pttype p2 on p2.pttype = o.pttype
                left join patient pt on pt.hn = o.hn
                left join ovst_seq os on os.vn = o.vn 
                left join drugitems_charge_list d on d.icode = o.icode
            where os.vn = ?`;
    const result = await db.raw(sql, [visitNo]);
    return result[0];
  }

  getLabRequest(db, columnName, searchNo, hospCode = hisHospcode) {
    columnName = columnName === 'visitNo' ? 'vn' : columnName;
    return db('lab_order as o')
      .leftJoin('lab_order_service as s', 'o.lab_order_number', 's.lab_order_number')
      .select(db.raw(`'${hospCode}' as hospcode`))
      .select('vn as visitno', 'lab.hn as hn', 'lab.an as an',
        'lab.lab_no as request_id',
        'lab.lab_code as LOCALCODE',
        'lab.lab_name as INVESTNAME',
        'lab.loinc as loinc',
        'lab.icdcm as icdcm',
        'lab.standard as cgd',
        'lab.cost as cost',
        'lab.lab_price as price',
        'lab.date as DATETIME_REPORT')
      .where(columnName, "=", searchNo)
      .limit(maxLimit);
  }

  getInvestigation(db: Knex, columnName: string, searchNo: string, hospCode = hisHospcode) {
    return this.getLabResult(db, columnName, searchNo);
  };

  getLabResult(db: Knex, columnName: string, searchNo: string) {
    columnName = columnName === 'visitNo' ? 'lab_head.vn' : columnName;
    columnName = columnName === 'hn' ? 'ovst.hn' : columnName;
    columnName = columnName === 'cid' ? 'patient.cid' : columnName;

    return db('lab_head')
      .leftJoin('lab_order', 'lab_head.lab_order_number', 'lab_order.lab_order_number')
      .leftJoin('lab_items', 'lab_order.lab_items_code', 'lab_items.lab_items_code')
      .leftJoin('lab_items_sub_group', 'lab_items.lab_items_sub_group_code', 'lab_items_sub_group.lab_items_sub_group_code')
      .innerJoin('ovst', 'lab_head.vn', 'ovst.vn')
      .innerJoin('patient', 'ovst.hn', 'patient.hn')
      .select(db.raw(`'${hisHospcode}' as HOSPCODE,'LAB' as INVESTTYPE`))
      .select('lab_head.vn', 'lab_head.vn as visitno', 'lab_head.vn as SEQ',
        'lab_head.hn as PID', 'patient.cid as CID',
        'lab_head.lab_order_number as request_id',
        'lab_order.lab_items_code as LOCALCODE', 'lab_items.tmlt_code as tmlt',
        'lab_head.form_name as lab_group',
        'lab_order.lab_items_name_ref as INVESTNAME',
        'lab_order.lab_order_result as INVESTVALUE',
        'lab_items.icode as ICDCM',
        'lab_items.lab_items_sub_group_code as GROUPCODE',
        'lab_items_sub_group.lab_items_sub_group_name as GROUPNAME')
      // .select(db.raw(`concat(lab_items.lab_items_unit, ' ', lab_order.lab_items_normal_value_ref) as UNIT`))
      .select(db.raw(`case when lab_order.lab_items_normal_value_ref then concat(lab_items.lab_items_unit,' (', lab_order.lab_items_normal_value_ref,')') else lab_items.lab_items_unit end  as UNIT`))
      .select(db.raw(`concat(lab_head.order_date, ' ', lab_head.order_time) as DATETIME_INVEST`))
      .select(db.raw(`concat(lab_head.report_date, ' ', lab_head.report_time) as DATETIME_REPORT`))
      .where(columnName, searchNo)
      .where(`lab_order.confirm`, 'Y')
      .whereNot(`lab_order.lab_order_result`, '')
      .whereNotNull('lab_order.lab_order_result')
      .limit(maxLimit);
  }

  getLabResult_old_source(db: Knex, columnName, searchNo, referID = '', hospCode = hisHospcode) {
    columnName = columnName === 'visitNo' ? 'lab.vn' : columnName;
    columnName = columnName === 'hn' ? 'ovst.hn' : columnName;
    columnName = columnName === 'cid' ? 'patient.cid' : columnName;

    return db('lab_order as o')
      .leftJoin(db.raw('lab_order_service as lab on o.lab_order_number=lab.lab_order_number and o.check_key_a=lab.lab_code'))
      .innerJoin('ovst', 'lab.vn', 'ovst.vn')
      .innerJoin('patient', 'ovst.hn', 'patient.hn')
      .select(db.raw(`'${hospCode}' as HOSPCODE`))
      .select(db.raw(`'LAB' as INVESTTYPE`))
      .select("lab.vn as visitno", "lab.vn", "lab.vn as SEQ",
        "ovst.hn as PID", "patient.cid as CID",
        "o.lab_order_number as request_id",
        "lab.lab_code as LOCALCODE",
        "lab.lab_name as lab_group", "o.lab_items_name_ref as INVESTNAME",
        "o.lab_order_result as INVESTRESULT",
        "o.lab_items_normal_value_ref as UNIT",
        "lab.icode as ICDCM", "o.update_datetime as DATETIME_REPORT")
      .select(db.raw("concat(ovst.vstdate,' ',ovst.vsttime) as DATETIME_INVEST"))
      .where(columnName, searchNo)
      .where(`o.confirm`, 'Y')
      .whereNot(`o.lab_order_result`, '')
      .whereRaw('!isnull(o.lab_order_result)')
      .limit(maxLimit);

    // const sql = `
    //     SELECT '${hospCode}' as HOSPCODE, "LAB" as INVESTTYPE,
    //         lab.vn as visitno, lab.vn, lab.vn as SEQ, 
    //         ovst.hn as HN, patient.cid as CID,
    //         o.lab_order_number as request_id,
    //         lab.lab_code as LOCALCODE,
    //         lab.lab_name as lab_group, o.lab_items_name_ref as INVESTNAME,
    //         o.lab_order_result as INVESTRESULT,
    //         o.lab_items_normal_value_ref as UNIT,
    //         lab.icode as ICDCM, o.update_datetime as DATETIME_REPORT,
    //         concat(ovst.vstdate,' ',ovst.vsttime) as DATETIME_INVEST
    //     FROM lab_order as o
    //         left Join lab_order_service as lab on o.lab_order_number=lab.lab_order_number and o.check_key_a=lab.lab_code
    //         left Join ovst on lab.vn=ovst.vn
    //         left Join patient on ovst.hn=patient.hn
    //     WHERE ${columnName}='${searchNo}' and o.confirm='Y' and o.lab_order_result!='' and !isnull(o.lab_order_result)
    //     LIMIT ${maxLimit}`;
    // const result = await db.raw(sql);
    // return result[0];
  }

  async getDrugOpd(db: Knex, visitNo, hospCode = hisHospcode) {
    const sql = `
            SELECT (select hospitalcode from opdconfig) as HOSPCODE,
                pt.hn as PID, pt.cid as CID,
                os.seq_id, os.vn as SEQ, os.vn,
                if(
                    opi.vstdate  is null 
                        or trim(opi.vstdate)='' 
                        or opi.vstdate  like '0000-00-00%',
                    '',
                    date_format(opi.vstdate ,'%Y-%m-%d')
                ) as date_serv,
                sp.provis_code as clinic,
                d.did as DID,d.tmt_tp_code as DID_TMT,
                d.name as dname,
                opi.qty as amount,
                d.packqty as unit,
                d.units  as unit_packing,
				concat(d.usage_code, ' ' , d.frequency_code, ' ', d.usage_unit_code, ' ', d.time_code) as usage_code,
				concat(drugusage.name1, ' ', drugusage.name2 , ' ' , drugusage.name3) as drug_usage,
				d.therapeutic as caution,
                format(opi.unitprice,2) as drugprice, 
                format(d.unitcost,2)  as drugcost, 
                opi.doctor as provider,
                if(
                    opi.last_modified  is null 
                        or trim(opi.last_modified)='' 
                        or opi.last_modified  like '0000-00-00%',
                    date_format(concat(opi.rxdate,' ',opi.rxtime),'%Y-%m-%d %H:%i:%s'),
                    date_format(opi.last_modified,'%Y-%m-%d %H:%i:%s')
                ) as d_update
                
            FROM
                opitemrece opi 
                left join ovst o on o.vn=opi.vn  and o.hn=opi.hn
                left join drugitems d on opi.icode=d.icode
                left join drugusage on d.drugusage=drugusage.drugusage
                left join spclty sp on o.spclty=sp.spclty
                left join person p on opi.hn=p.patient_hn 
                left join patient pt on pt.hn = o.hn
                left join ovst_seq os on os.vn = o.vn 
                
            WHERE 
                (opi.an is null or opi.an ='') 
                and opi.vn not in (select i.vn from ipt i where i.vn=opi.vn) 
                and opi.icode in (select d.icode from drugitems d) 
                and os.vn = '${visitNo}'
        `;

    // const sql = `
    //     select 
    //         (select hospitalcode from opdconfig) as hospcode,
    //         pt.hn as pid, pt.cid,
    //         os.seq_id, os.vn as seq, os.vn,
    //         if(
    //             opi.vstdate  is null 
    //                 or trim(opi.vstdate)='' 
    //                 or opi.vstdate  like '0000-00-00%',
    //             '',
    //             date_format(opi.vstdate ,'%Y-%m-%d')
    //         ) as date_serv,
    //         sp.provis_code as clinic,
    //         d.did as didstd, d.tmt_tp_code as tmt,
    //         d.name as dname,
    //         opi.qty as amount,
    //         d.packqty as unit,
    //         d.units  as unit_packing,
    //         format(opi.unitprice,2) as drugprice, 
    //         format(d.unitcost,2)  as drugcost, 
    //         opi.doctor as provider,
    //         if(
    //             opi.last_modified  is null 
    //                 or trim(opi.last_modified)='' 
    //                 or opi.last_modified  like '0000-00-00%',
    //             date_format(concat(opi.rxdate,' ',opi.rxtime),'%Y-%m-%d %H:%i:%s'),
    //             date_format(opi.last_modified,'%Y-%m-%d %H:%i:%s')
    //         ) as d_update

    //     from 
    //         opitemrece opi 
    //         left join ovst o on o.vn=opi.vn  and o.hn=opi.hn
    //         left join drugitems d on opi.icode=d.icode
    //         left join spclty sp on o.spclty=sp.spclty
    //         left join person p on opi.hn=p.patient_hn 
    //         left join patient pt on pt.hn = o.hn
    //         left join ovst_seq os on os.vn = o.vn 

    //     where 
    //         (opi.an is null or opi.an ='') 
    //         and opi.vn not in (select i.vn from ipt i where i.vn=opi.vn) 
    //         and opi.icode in (select d.icode from drugitems d) 
    //         and os.vn = '${visitNo}'
    //     `;
    const result = await db.raw(sql);
    return result[0];
  }

  async getAdmission(db: Knex, columnName: string, searchValue: any, hospCode = hisHospcode, isRefer = true) {
    columnName = columnName === 'an' ? 'i.an' : columnName;
    columnName = columnName === 'hn' ? 'i.hn' : columnName;
    columnName = columnName === 'visitNo' ? 'q.vn' : columnName;
    columnName = columnName === 'dateadmit' ? 'i.regdate' : columnName;
    columnName = columnName === 'datedisc' ? 'i.dchdate' : columnName;

    let sqlCommand = db('ipt as i')
      .leftJoin('an_stat as a', 'i.an', 'a.an')
      .leftJoin('iptdiag as idx', 'i.an', 'idx.an')
      .leftJoin('patient as pt', 'i.hn', 'pt.hn')
      .leftJoin('person as p', 'p.patient_hn', 'pt.hn')
      .leftJoin('ovst as o', 'o.vn', 'i.vn')
      .leftJoin('ovst_seq as q', 'q.vn', 'o.vn')
      .leftJoin('opdscreen as os', 'o.vn', 'os.vn')
      .leftJoin('spclty as s', 'i.spclty', 's.spclty')
      .leftJoin('pttype as p1', 'p1.pttype', 'i.pttype')
      .leftJoin('provis_instype as ps', 'ps.CODE', 'p1.nhso_code')
      .leftJoin('dchtype as dt', 'i.dchtype', 'dt.dchtype')
      .leftJoin('dchstts as ds', 'i.dchstts', 'ds.dchstts')
      .leftJoin('opitemrece as c', 'c.an', 'i.an')
      .leftJoin('doctor', 'a.dx_doctor', 'doctor.code')
      .leftJoin('ward', 'i.ward', 'ward.ward');
    if (Array.isArray(searchValue)) {
      sqlCommand.whereIn(columnName, searchValue);
    } else {
      sqlCommand.where(columnName, searchValue);
    }
    if (isRefer) {
      sqlCommand.whereRaw('LENGTH(i.rfrilct) IN (5,9)'); // get only referin
    }
    return sqlCommand
      .select(db.raw(`? as HOSPCODE`, [hisHospcode]),
        'i.hn as PID', 'q.seq_id', 'o.vn as SEQ',
        'i.an AS AN', 'pt.cid', 'pt.sex as SEX', 'pt.birthday as dob',
        db.raw(`date_format(concat(i.regdate, ' ', i.regtime),'%Y-%m-%d %H:%i:%s') as datetime_admit`),
        'i.ward as WARD_LOCAL',
        db.raw(`CASE WHEN s.provis_code IS NULL THEN '' ELSE s.provis_code END AS wardadmit`),
        `ward.name as WARDADMITNAME`,
        db.raw(`CASE WHEN ps.pttype_std_code THEN '' ELSE ps.pttype_std_code END AS instype`),
        db.raw(`RIGHT((SELECT export_code FROM ovstist WHERE ovstist = i.ivstist),1) AS typein`),
        'i.rfrilct as referinhosp', 'i.rfrics as causein',
        db.raw(`cast(
                    IF (
                        i.bw = 0,'',
                            IF (
                                i.bw IS NOT NULL,
                                cast(i.bw / 1000 AS DECIMAL(5, 1)),
                                IF (
                                    os.bw = 0,'',
                                    cast(os.bw AS DECIMAL(5, 1))
                                )
                            )
                    ) AS CHAR (5)
                ) admitweight,
                IF (os.height = 0,'',os.height) admitheight,
                CASE WHEN i.dchdate IS NULL THEN '' ELSE date_format(concat(i.dchdate, ' ', i.dchtime),'%Y-%m-%d %H:%i:%s') END AS datetime_disch,
                CASE WHEN s.provis_code IS NULL THEN '' ELSE s.provis_code END AS warddisch,
                ward.name as WARDDISCHNAME,
                CASE WHEN ds.nhso_dchstts IS NULL THEN '' ELSE ds.nhso_dchstts END AS dischstatus,
                CASE WHEN dt.nhso_dchtype IS NULL THEN '' ELSE dt.nhso_dchtype END AS dischtype,
                IF(i.dchtype = '04',i.rfrolct,'') AS referouthosp,
                IF (
                    i.dchtype = 04,            
                    IF (
                        i.rfrocs = 7,
                        '5',            
                        IF (
                            i.rfrocs IS NOT NULL,
                            '1',
                            ''
                        )
                    ),
                    ''
                ) causeout,
                CASE WHEN sum(c.qty * c.cost) IS NULL THEN 0 ELSE ROUND(sum(c.qty * c.cost),0) END AS cost,
                CASE WHEN a.uc_money IS NULL THEN 0.00 ELSE ROUND(a.uc_money,2) END AS price,
                ROUND(
                    sum(
                        IF (
                            c.paidst IN (01, 03),
                            c.sum_price,
                            0
                            )
                    ),
                    2
                ) payprice`),
        db.raw(`CASE WHEN a.paid_money IS NULL THEN 0.00 ELSE ROUND(a.paid_money,2) END AS actualpay`),
        'a.dx_doctor as dr', 'doctor.licenseno as provider',
        db.raw(`CASE WHEN idx.modify_datetime IS NULL THEN '' ELSE date_format(idx.modify_datetime,'%Y-%m-%d %H:%i:%s') END AS d_update`),
        'i.drg', 'a.rw', 'i.adjrw', 'i.wtlos',
        db.raw(`CASE WHEN i.grouper_err IS NULL THEN 1 ELSE i.grouper_err END AS error,
                CASE WHEN i.grouper_warn IS NULL THEN 64 ELSE i.grouper_warn END AS warning,
                CASE WHEN i.grouper_actlos IS NULL THEN 0 ELSE i.grouper_actlos END AS actlos,
                CASE WHEN i.grouper_version IS NULL THEN '5.1.3' ELSE i.grouper_version END AS grouper_version,
                CASE WHEN i.grouper_version IS NULL THEN '5.1.3' ELSE i.grouper_version END AS grouper_version
        `))
      .groupBy('i.an');
  }

  async getDiagnosisIpd(db: Knex, columnName: string, searchNo: any, hospCode = hisHospcode) {
    const client = db.client.config.client;
    const isPostgres = ['pg', 'postgres', 'postgresql'].includes(client);

    // normalize columnName
    columnName = columnName === 'visitNo' ? 'q.vn' : columnName;
    columnName = columnName === 'an' ? 'ipt.an' : columnName;

    // 🔹 Helper: format datetime
    const formatDateTime = (dateField: string, timeField: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
        CASE 
          WHEN CONCAT(${dateField}, ' ', ${timeField}) IS NULL 
            OR TRIM(CONCAT(${dateField}, ' ', ${timeField})) = '' 
            OR CONCAT(${dateField}, ' ', ${timeField}) LIKE '0000-00-00%'
          THEN ''
          ELSE TO_CHAR(TO_TIMESTAMP(CONCAT(${dateField}, ' ', ${timeField}), 'YYYY-MM-DD HH24:MI:SS'), 'YYYY-MM-DD HH24:MI:SS')
        END as ${alias}
      `);
      }
      return db.raw(`
      IFNULL(
        DATE_FORMAT(CONCAT(${dateField}, ' ', ${timeField}), '%Y-%m-%d %H:%i:%s'),
        ''
      ) as ${alias}
    `);
    };

    const formatModifyDate = (field: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
        COALESCE(
          TO_CHAR(${field}, 'YYYY-MM-DD HH24:MI:SS'),
          TO_CHAR(NOW(), 'YYYY-MM-DD HH24:MI:SS')
        ) as ${alias}
      `);
      }
      return db.raw(`
      IFNULL(
        DATE_FORMAT(${field}, '%Y-%m-%d %H:%i:%s'),
        DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s')
      ) as ${alias}
    `);
    };

    let query = db('iptdiag')
      .leftJoin('ipt', 'ipt.an', 'iptdiag.an')
      .leftJoin('ovst_seq as q', 'q.vn', 'ipt.vn')
      .leftJoin('patient as pt', 'pt.hn', 'ipt.hn')
      .leftJoin('person as p', 'p.patient_hn', 'ipt.hn')
      .leftJoin('icd10_sss as icd', 'iptdiag.icd10', 'icd.code')
      .leftJoin('spclty', 'spclty.spclty', 'ipt.spclty')
      .leftJoin('doctor', 'iptdiag.doctor', 'doctor.code')
      .select(
        db.raw('? as hospcode', [hospCode]),
        'pt.hn as pid',
        'ipt.an as an',
        db.raw(`${formatDateTime('ipt.regdate', 'ipt.regtime', 'datetime_admit')}`),
        db.raw(`CONCAT('0', RIGHT(spclty.provis_code${isPostgres ? '::text' : ''}, 4)) as warddiag`),
        'iptdiag.diagtype as diagtype',
        'iptdiag.icd10 as diagcode',
        'icd.name as diagname',
        'doctor.licenseno as provider',
        db.raw(`${formatModifyDate('iptdiag.modify_datetime', 'd_update')}`),
        'pt.cid as cid');

    if (Array.isArray(searchNo)) {
      query = query.whereIn(columnName, searchNo);
    } else {
      query = query.where(columnName, searchNo);
    }
    return await query.orderBy(['ipt.an', 'iptdiag.diagtype']);
  }
  async getDiagnosisIpdAccident(db: Knex, dateStart: any, dateEnd: any, hospCode = hisHospcode) {
    if (dateStart & dateEnd) {
      return db('iptdiag as dx')
        .innerJoin('ipt as ipd', 'dx.an', 'ipd.an')
        .innerJoin('icd10_sss as icd', 'dx.icd10', 'icd.code')
        .select('dx.*', 'icd.name AS diagname')
        .whereBetween('ipd.dchdate', [dateStart, dateEnd])
        .whereRaw(`LEFT(dx.icd10,1) IN ('V','W','X','Y')`)
        .limit(maxLimit);
    } else {
      throw new Error('Invalid parameters');
    }
  }

  async getProcedureIpd(db: Knex, an: any, hospCode = hisHospcode) {
    const client = db.client.config.client;
    const isPostgres = ['pg', 'postgres', 'postgresql'].includes(client);

    // 🔹 Helper: format datetime with CONCAT
    const formatDateTime = (dateField: string, timeField: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
          CASE 
            WHEN ${dateField} IS NULL OR ${dateField}::text LIKE '0000-00-00%'
            THEN ''
            ELSE TO_CHAR(TO_TIMESTAMP(CONCAT(${dateField}, ' ', ${timeField}), 'YYYY-MM-DD HH24:MI:SS'), 'YYYY-MM-DD HH24:MI:SS')
          END as ${alias}
        `);
      }
      return db.raw(`
        IF(
          ${dateField} IS NULL OR ${dateField} = '0000-00-00',
          '',
          DATE_FORMAT(CONCAT(${dateField}, ' ', ${timeField}), '%Y-%m-%d %H:%i:%s')
        ) as ${alias}
      `);
    };

    // Helper: format single datetime field
    const formatSingleDateTime = (dateTimeField: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
          CASE 
            WHEN ${dateTimeField} IS NULL OR ${dateTimeField}::text LIKE '0000-00-00%'
            THEN ''
            ELSE TO_CHAR(${dateTimeField}::timestamp, 'YYYY-MM-DD HH24:MI:SS')
          END as ${alias}`);
      }
      return db.raw(`
        IF(
          ${dateTimeField} IS NULL OR ${dateTimeField} LIKE '0000-00-00%',
          '',
          DATE_FORMAT(${dateTimeField}, '%Y-%m-%d %H:%i:%s')
        ) as ${alias}
      `);
    };

    // Helper: format discharge date
    const formatDischargeDate = (alias: string) => {
      if (isPostgres) {
        return db.raw(`
          CASE 
            WHEN ipt.dchdate IS NOT NULL AND ipt.dchdate::text != '0000-00-00'
            THEN TO_CHAR(TO_TIMESTAMP(CONCAT(ipt.dchdate, ' ', ipt.dchtime), 'YYYY-MM-DD HH24:MI:SS'), 'YYYY-MM-DD HH24:MI:SS')
            ELSE ''
          END as ${alias}
        `);
      }
      return db.raw(`
        IF(
          ipt.dchdate IS NOT NULL AND ipt.dchdate != '0000-00-00',
          DATE_FORMAT(CONCAT(ipt.dchdate, ' ', ipt.dchtime), '%Y-%m-%d %H:%i:%s'),
          ''
        ) as ${alias}
      `);
    };

    // Helper: format price
    const formatPrice = (priceField: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
          CASE 
            WHEN ${priceField} IS NOT NULL 
            THEN REPLACE(TO_CHAR(${priceField}, 'FM999999990.00'), ',', '')
            ELSE '0.00'
          END as ${alias}
        `);
      }
      return db.raw(`
        IF(
          ${priceField} IS NOT NULL,
          REPLACE(FORMAT(${priceField}, 2), ',', ''),
          FORMAT(0, 2)
        ) as ${alias}
      `);
    };

    const query = db('ipt_nurse_oper as i')
      .leftJoin('an_stat as a', 'a.an', 'i.an')
      .leftJoin('ipt', 'ipt.an', 'a.an')
      .leftJoin('patient as pt', 'pt.hn', 'ipt.hn')
      .leftJoin('person as p', 'p.patient_hn', 'ipt.hn')
      .leftJoin('spclty', 'spclty.spclty', 'ipt.spclty')
      .leftJoin('ipt_oper_code as ipc', 'ipc.ipt_oper_code', 'i.ipt_oper_code')
      .leftJoin('doctor', 'i.doctor', 'doctor.code')
      .select(
        db.raw('? as hospcode', [hospCode]),
        'pt.hn as pid',
        'ipt.an',
        formatDateTime('ipt.regdate', 'ipt.regtime', 'datetime_admit'),
        db.raw(`CONCAT('0', RIGHT(spclty.provis_code${isPostgres ? '::text' : ''}, 4)) as wardstay`),
        'ipc.icd9cm as procedcode',
        formatSingleDateTime('i.begin_date_time', 'timestart'),
        formatSingleDateTime('i.end_date_time', 'timefinish'),
        formatPrice('ipc.price', 'serviceprice'),
        'doctor.licenseno as provider',
        formatDischargeDate('d_update')
      );
    if (Array.isArray(an)) {
      query.whereIn('ipt.an', an);
    } else {
      query.where('ipt.an', an);
    }
    const result = await query;
    return result;
  }

  async getChargeIpd(db: Knex, an: any, hospCode = hisHospcode) {
    const client = db.client.config.client;
    const isPostgres = ['pg', 'postgres', 'postgresql'].includes(client);

    // 🔹 Helper: format datetime
    const formatDateTime = (dateField: string, timeField: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
          CASE 
            WHEN CONCAT(${dateField}, ' ', ${timeField}) IS NULL 
              OR TRIM(CONCAT(${dateField}, ' ', ${timeField})) = '' 
              OR CONCAT(${dateField}, ' ', ${timeField}) LIKE '0000-00-00%'
            THEN ''
            ELSE TO_CHAR(TO_TIMESTAMP(CONCAT(${dateField}, ' ', ${timeField}), 'YYYY-MM-DD HH24:MI:SS'), 'YYYY-MM-DD HH24:MI:SS')
          END as ${alias}
        `);
      }
      return db.raw(`
        IF(
          CONCAT(${dateField}, ' ', ${timeField}) IS NULL 
            OR TRIM(CONCAT(${dateField}, ' ', ${timeField})) = '' 
            OR CONCAT(${dateField}, ' ', ${timeField}) LIKE '0000-00-00%',
          '',
          DATE_FORMAT(CONCAT(${dateField}, ' ', ${timeField}), '%Y-%m-%d %H:%i:%s')
        ) as ${alias}
      `);
    };

    let query = db('opitemrece as o')
      .leftJoin('ipt', function () {
        this.on('o.hn', '=', 'ipt.hn')
          .andOn('o.an', '=', 'ipt.an');
      })
      .leftJoin('person as p', 'o.hn', 'p.patient_hn')
      .leftJoin('spclty as sp', 'sp.spclty', 'ipt.spclty')
      .leftJoin('provis_instype as psi', 'psi.code', 'ipt.pttype')
      .leftJoin('patient as pt', 'pt.hn', 'ipt.hn')
      .leftJoin('drugitems_charge_list as d', 'd.icode', 'o.icode')
      .where(function () {
        this.where('o.an', '<>', '').orWhereNotNull('o.an');
      })
      .where('o.unitprice', '<>', '0');

    if (Array.isArray(an)) {
      query.whereIn('ipt.an', an);
    } else {
      query.where('ipt.an', an);
    }

    if (isPostgres) {
      query.select(
        db.raw('? as hospcode', [hospCode]),
        'pt.hn as pid',
        'o.an as an',
        formatDateTime('ipt.regdate', 'ipt.regtime', 'datetime_admit'),
        db.raw(`CONCAT('1', RIGHT(sp.provis_code::text, 4)) as wardstay`),
        'o.income as chargeitem',
        db.raw(`CASE 
          WHEN d.charge_list_id IS NULL OR d.charge_list_id = '' 
          THEN '000000'
          ELSE RIGHT(CONCAT('000000', d.charge_list_id::text), 6)
        END as chargelist`),
        db.raw(`TO_CHAR(o.qty, 'FM999999999990.00') as quantity`),
        db.raw(`CASE 
          WHEN psi.pttype_std_code IS NULL OR psi.pttype_std_code = '' 
          THEN '9100'
          ELSE psi.pttype_std_code
        END as instype`),
        db.raw(`TO_CHAR(o.cost, 'FM999999999990.00') as cost`),
        db.raw(`TO_CHAR(o.sum_price, 'FM999999999990.00') as price`),
        db.raw(`'0.00' as payprice`),
        formatDateTime('o.rxdate', 'o.rxtime', 'd_update')
      );
    } else {
      // MySQL
      query.select(
        db.raw('? as hospcode', [hospCode]),
        'pt.hn as pid',
        'o.an as an',
        formatDateTime('ipt.regdate', 'ipt.regtime', 'datetime_admit'),
        db.raw(`CONCAT('1', RIGHT(sp.provis_code, 4)) as wardstay`),
        'o.income as chargeitem',
        db.raw(`IF(
          d.charge_list_id IS NULL OR d.charge_list_id = '', 
          '000000',
          RIGHT(CONCAT('000000', d.charge_list_id), 6)
        ) as chargelist`),
        db.raw(`FORMAT(o.qty, 2) as quantity`),
        db.raw(`IF(
          psi.pttype_std_code IS NULL OR psi.pttype_std_code = '', 
          '9100',
          psi.pttype_std_code
        ) as instype`),
        db.raw(`FORMAT(o.cost, 2) as cost`),
        db.raw(`FORMAT(o.sum_price, 2) as price`),
        db.raw(`'0.00' as payprice`),
        formatDateTime('o.rxdate', 'o.rxtime', 'd_update')
      );
    }

    const result = await query;
    return result;
  }

  async getDrugIpd(db: Knex, an: any, hospCode = hisHospcode) {
    const client = db.client.config.client;
    const isPostgres = ['pg', 'postgres', 'postgresql'].includes(client);

    // 🔹 Helper: format datetime
    const formatDateTime = (dateField: string, timeField: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`
          CASE 
            WHEN CONCAT(${dateField}, ' ', ${timeField}) IS NULL 
              OR TRIM(CONCAT(${dateField}, ' ', ${timeField})) = '' 
              OR CONCAT(${dateField}, ' ', ${timeField}) LIKE '0000-00-00%'
            THEN ''
            ELSE TO_CHAR(TO_TIMESTAMP(CONCAT(${dateField}, ' ', ${timeField}), 'YYYY-MM-DD HH24:MI:SS'), 'YYYY-MM-DD HH24:MI:SS')
          END as ${alias}
        `);
      }
      return db.raw(`
        IFNULL(
          DATE_FORMAT(CONCAT(${dateField}, ' ', ${timeField}), '%Y-%m-%d %H:%i:%s'),
          ''
        ) as ${alias}
      `);
    };

    const formatDateOnly = (field: string, alias: string) => {
      if (isPostgres) {
        return db.raw(`COALESCE(TO_CHAR(${field}, 'YYYY-MM-DD'), '') as ${alias}`);
      }
      return db.raw(`IFNULL(DATE_FORMAT(${field}, '%Y-%m-%d'), '') as ${alias}`);
    };

    const formatNumber = (expr: string, alias: string, precision = 2) => {
      if (isPostgres) {
        return db.raw(`TO_CHAR(${expr}, 'FM999999999990.${'0'.repeat(precision)}') as ${alias}`);
      }
      return db.raw(`CAST(${expr} AS DECIMAL(11,${precision})) as ${alias}`);
    };

    let query = db('ipt as i')
      .leftJoin('an_stat as a', 'a.an', 'i.an')
      .leftJoin('opitemrece as o', 'o.an', 'i.an')
      .leftJoin('patient as pt', 'pt.hn', 'i.hn')
      .leftJoin('person as p', 'p.patient_hn', 'pt.hn')
      .leftJoin('spclty as s', 's.spclty', 'i.spclty')
      .leftJoin('drugitems as d', 'd.icode', 'o.icode')
      .leftJoin('medplan_ipd as m', function () {
        this.on('m.an', '=', 'o.an').andOn('m.icode', '=', 'o.icode');
      })
      .whereNotNull('d.icode')
      .where('o.qty', '<>', 0)
      .where('o.sum_price', '>', 0)
      .groupBy('i.an', 'o.icode', 'typedrug')
      .orderBy(['i.an', 'typedrug', 'o.icode'])
      .select(
        db.raw('? as hospcode', [hospCode]),
        db.raw(`COALESCE(p.person_id, '') as pid`),
        db.raw(`COALESCE(i.an, '') as an`),
        formatDateTime('i.regdate', 'i.regtime', 'datetime_admit'),
        db.raw(`COALESCE(s.provis_code, '') as wardstay`),
        db.raw(`CASE WHEN o.item_type='H' THEN '2' ELSE '1' END as typedrug`),
        db.raw(`COALESCE(d.did, '') as didstd`),
        db.raw(`COALESCE(CONCAT(d.name, ' ', d.strength), '') as dname`),
        formatDateOnly('m.orderdate', 'datestart'),
        formatDateOnly('m.offdate', 'datefinish'),
        db.raw(`CAST(SUM(COALESCE(o.qty,0)) AS DECIMAL(12,0)) as amount`),
        db.raw(`COALESCE(d.provis_medication_unit_code, '') as unit`),
        db.raw(`COALESCE(d.packqty, '') as unit_packing`),
        formatNumber('COALESCE(d.unitprice,0)', 'drugprice'),
        formatNumber(`CASE WHEN d.unitcost IS NULL OR d.unitcost=0 THEN COALESCE(d.unitprice,0) ELSE d.unitcost END`, 'drugcost'),
        'o.doctor as provider',
        formatDateTime('o.rxdate', 'o.rxtime', 'd_update'),
        'pt.cid as cid'
      );

    if (Array.isArray(an)) {
      query.whereIn('i.an', an);
    } else {
      query.where('i.an', an);
    }
    const result = await query;
    return result;
  }

  async getAccident(db: Knex, visitNo: any, hospCode = hisHospcode) {
    if (!visitNo) {
      throw new Error('visitNo is required');
    }
    let query = db('er_regist er')
      .leftJoin('ovst as o', 'er.vn', 'o.vn')
      .leftJoin('er_pt_type as t', 't.er_pt_type', 'er.er_pt_type')
      .leftJoin('ovst_seq as q', 'o.vn', 'q.vn')
      .leftJoin('patient as pt', 'pt.hn', 'o.hn')
      .leftJoin('person as p', 'p.patient_hn', 'pt.hn')
      .leftJoin('er_nursing_detail as d', 'er.vn', 'd.vn')
      .leftJoin('er_nursing_visit_type as vt', 'vt.visit_type', 'd.visit_type')
      .leftJoin('accident_transport_type as tt', 'tt.accident_transport_type_id', 'd.accident_transport_type_id')
      .select(db.raw('(select hospitalcode from opdconfig) as hospcode'),
        'o.hn',
        'o.hn as pid',
        'p.cid',
        'q.seq_id',
        'q.vn as seq',
        db.raw("date_format(concat(o.vstdate, ' ', o.vsttime),'%Y-%m-%d %H:%i:%s') datetime_serv"),
        db.raw("date_format(concat(o.vstdate, ' ', o.vsttime),'%Y-%m-%d %H:%i:%s') datetime_ae"),
        db.raw('CASE WHEN d.er_accident_type_id IS NULL THEN \'\' ELSE lpad(d.er_accident_type_id,2,\'0\') END as aetype'),
        db.raw('CASE WHEN vt.export_code IS NULL THEN \'1\' ELSE vt.export_code END as typein_ae'),
        db.raw('CASE WHEN d.accident_person_type_id IS NULL THEN \'9\' ELSE d.accident_person_type_id END as traffic'),
        db.raw('CASE WHEN tt.export_code IS NULL THEN \'99\' ELSE tt.export_code END as vehicle'),
        db.raw('CASE WHEN d.accident_alcohol_type_id IS NULL THEN \'9\' ELSE d.accident_alcohol_type_id END as alcohol'),
        db.raw('CASE WHEN d.accident_drug_type_id IS NULL THEN \'9\' ELSE d.accident_drug_type_id END as nacrotic_drug'),
        db.raw('CASE WHEN d.accident_belt_type_id IS NULL THEN \'9\' ELSE d.accident_belt_type_id END as belt'),
        db.raw('CASE WHEN d.accident_helmet_type_id IS NULL THEN \'9\' ELSE d.accident_helmet_type_id END as helmet'),
        db.raw('CASE WHEN d.accident_airway_type_id IS NULL THEN \'3\' ELSE d.accident_airway_type_id END as airway'),
        db.raw('CASE WHEN d.accident_bleed_type_id IS NULL THEN \'3\' ELSE d.accident_bleed_type_id END as stopbleed'),
        db.raw('CASE WHEN d.accident_splint_type_id IS NULL THEN \'3\' ELSE d.accident_splint_type_id END as splint'),
        db.raw('CASE WHEN d.accident_fluid_type_id IS NULL THEN \'3\' ELSE d.accident_fluid_type_id END as fluid'),
        db.raw('CASE WHEN d.er_emergency_type IS NULL THEN \'6\' ELSE d.er_emergency_type END as urgency'),
        db.raw('IF (d.gcs_e IN (1, 2, 3, 4),d.gcs_e,\'4\') as coma_eye'),
        db.raw('IF (d.gcs_v IN (1, 2, 3, 4, 5),d.gcs_v,\'5\') as coma_speak'),
        db.raw('IF (d.gcs_m IN (1, 2, 3, 4, 5, 6),d.gcs_m,\'6\') as coma_movement'),
        db.raw("date_format(now(), '%Y-%m-%d %H:%i:%s') as d_update")
      );
    if (Array.isArray(visitNo)) {
      query.whereIn('q.vn', visitNo);
    } else {
      query.where('q.vn', visitNo);
    }
    return await query;
  }

  async getDrugAllergy__(db: Knex, hn, hospCode = hisHospcode) {
    const sql = `
            select 
                (select hospitalcode from opdconfig) as hospcode,
                pt.hn as pid,
                if(
                    oe.report_date is null 
                        or trim(oe.report_date)=' ' 
                        or oe.report_date like '0000-00-00%',
                        '',
                        date_format(oe.report_date,'%Y-%m-%d')
                ) as daterecord,
                di.std_code  as drugallergy,
                oe.agent as dname,
                (select case
                    when 
                        oe.allergy_relation_id in ('1','2','3','4','5') 
                    then 
                        oe.allergy_relation_id
                    else 
                        '1' 
                    end
                ) as typedx,
                oe.seriousness_id as alevel,
                '' as symptom,
                '' as informant,
                (select distinct opdconfig.hospitalcode from opdconfig) as informhosp,
                if(
                    oe.update_datetime is null 
                        or trim(oe.update_datetime) = '' 
                        or oe.update_datetime like '0000-00-00%', 
                    '', 
                    date_format(oe.update_datetime,'%Y-%m-%d %H:%i:%s')
                ) as d_update
                
            from 
                opd_allergy  oe
                left join drugitems_register di on oe.agent=di.drugname
                left join patient pt on oe.hn=pt.hn
                left join person p on oe.hn=p.patient_hn
                
            where                 
                oe.hn = '${hn}'
            `;
    const result = await db.raw(sql);
    return result[0];
  }
  async getDrugAllergy(db: Knex, hn, hospCode = hisHospcode) {
    return db('opd_allergy as oe')
      .leftJoin('drugitems_register as di', 'oe.agent', 'di.drugname')
      .leftJoin('patient', 'oe.hn', 'patient.hn')
      .leftJoin('person', 'oe.hn', 'person.patient_hn')
      .select(db.raw('(select distinct opdconfig.hospitalcode from opdconfig) as HOSPCODE'))
      .select('patient.hn as PID', 'patient.cid as CID', 'di.std_code as DRUGALLERGY',
        'oe.agent as DNAME', 'oe.seriousness_id as ALEVE',
        'oe.symptom as DETAIL', 'oe.opd_allergy_source_id as INFORMANT')
      .select(db.raw(`if(oe.report_date is null 
                    or trim(oe.report_date)=' ' 
                    or oe.report_date like '0000-00-00%',
                    '', date_format(oe.report_date,'%Y-%m-%d')) as DATERECORD`))
      .select(db.raw('(select distinct opdconfig.hospitalcode from opdconfig) as INFORMHOSP'))
      .select(db.raw(`(select case when 
                    oe.allergy_relation_id in ('1','2','3','4','5') 
                then  oe.allergy_relation_id
                else  '1'  end) as TYPEDX`))
      .select(db.raw(`oe.symptom as SYMPTOM`))
      .select(db.raw(`if(oe.update_datetime is null or trim(oe.update_datetime) = '' 
                or oe.update_datetime like '0000-00-00%', '', 
                date_format(oe.update_datetime,'%Y-%m-%d %H:%i:%s')) as D_UPDATE`))
      .where('oe.hn', hn)
  }

  async getAppointment(db: Knex, columnName: string, searchValue: any, lastupdateLimit = null) {
    const colMap: Record<string, string> = {
      fu_date: "nextdate",
      visit_date: "vstdate",
      visitno: "vn",
      visitNo: "vn",
      hn: "hn",
      vn: "vn",
      an: "an"
    };

    const mapped = colMap[columnName] || null;
    if (!mapped) {
      throw new Error(`Invalid columnName: ${columnName}`);
    }

    // 2) normalize date เฉพาะฟิลด์วันที่
    if (columnName === "fu_date" || columnName === "visit_date") {
      if (Array.isArray(searchValue)) {
        searchValue = searchValue.map((d) => dayjs(d).format("YYYY-MM-DD"));
      } else {
        searchValue = dayjs(searchValue).format("YYYY-MM-DD");
      }
    }

    // 3) build query
    lastupdateLimit = lastupdateLimit || dayjs().subtract(120, 'minutes').format('YYYY-MM-DD HH:mm:ss');
    let query = db({ o: "oapp" })
      .join({ p: "patient" }, "o.hn", "p.hn")
      .join({ c: "clinic" }, "c.clinic", "o.clinic")
      .join({ ovst: "ovst" }, "o.vn", "ovst.vn")
      .join({ d: "doctor" }, "d.code", "o.doctor")
      .join({ oa: "oapp_status" }, "oa.oapp_status_id", "o.oapp_status_id")
      .leftJoin({ pt: "pttype" }, "o.next_pttype", "pt.pttype");

    // 4) apply filter (DATE เป็น DATE อยู่แล้ว → whereIn/where ใช้ได้ทั้ง mysql/pg)
    const colRef = `o.${mapped}`;
    if (Array.isArray(searchValue)) {
      query = query.whereIn(colRef, searchValue);
    } else {
      query = query.where(colRef, searchValue);
    }

    // 5) select
    query = query
      .select([
        db.raw("? AS hospcode", [hisHospcode]),
        db.raw("oapp_id AS appointment_id"),
        "o.hn", "o.an", "o.vn", "o.visit_vn", 'p.cid',
        db.raw("CASE WHEN o.patient_visit = 'Y' THEN 1 ELSE 0 END AS isvisited"),
        // db.raw("o.vstdate AS visit_date"),
        db.raw("concat(o.vstdate,' ',ovst.vsttime) AS visit_date"),
        db.raw("o.nextdate AS apdate"),
        db.raw("o.nexttime AS aptime"),
        "o.clinic",
        db.raw("c.name AS clinicName"),
        db.raw("o.doctor AS dr_code"),
        db.raw("d.name AS dr_name"),
        db.raw("d.licenseno AS provider"),
        db.raw("pt.name AS pt_name"),
        db.raw("o.app_cause AS cause"),
        "o.note",
        db.raw("CASE WHEN o.note1 IS NULL OR o.note1 = '' THEN o.perform_text ELSE o.note1 END AS prepare_text"),
        db.raw("o.lab_list_text AS lab"),
        db.raw("o.xray_list_text AS xray"),
        db.raw("o.contact_point AS apvisit_area"),
        db.raw("CASE WHEN o.oapp_status_id = 1 THEN 1 ELSE 0 END AS isactive"),
        db.raw("o.update_datetime as d_update"),
        db.raw("? as isactive", [1])
      ])
      .whereNotNull("o.nextdate")
      .whereRaw("o.vstdate < o.nextdate")
      .where("o.update_datetime ", "<=", lastupdateLimit);

    return query.orderBy([{ column: "o.nextdate" }, { column: "o.nexttime" }]).limit(maxLimit);
  }

  async getReferHistory(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    //columnName = visitNo, referNo
    columnName = columnName === 'visitNo' ? 'os.vn' : columnName;
    columnName = columnName === 'vn' ? 'os.vn' : columnName;
    columnName = columnName === 'seq_id' ? 'os.seq_id' : columnName;
    columnName = columnName === 'referNo' ? 'ro.refer_number' : columnName;
    const sql = `
            select
                (select hospitalcode from opdconfig) as HOSPCODE,
                ro.refer_number as REFERID,
                concat((select hospitalcode from opdconfig),ro.refer_number ) as REFERID_PROVINCE,
                pt.hn as PID, pt.cid,
                os.seq_id, os.vn as SEQ,
                o.an as AN,
                o.i_refer_number as REFERID_ORIGIN,
                o.rfrilct as HOSPCODE_ORIGIN,
                if(
                    concat(o.vstdate,' ', o.vsttime) is null 
                        or trim(concat(o.vstdate,' ', o.vsttime)) = '' 
                        or concat(o.vstdate,' ', o.vsttime) like '0000-00-00%',
                    '',
                    date_format(concat(o.vstdate,' ', o.vsttime),'%Y-%m-%d %H:%i:%s')
                ) as DATETIME_SERV,
                if(
                    concat(i.regdate,' ', i.regtime) is null 
                        or trim(concat(i.regdate,' ', i.regtime)) = '' 
                        or concat(i.regdate,' ', i.regtime) like '0000-00-00%',
                    '',
                    date_format(concat(i.regdate,' ', i.regtime),'%Y-%m-%d %H:%i:%s')
                ) as DATETIME_ADMIT,
                if(
                    concat(ro.refer_date, ' ', ro.refer_time) is null 
                        or trim(concat(ro.refer_date, ' ', ro.refer_time)) = '' 
                        or concat(ro.refer_date, ' ', ro.refer_time) like '0000-00-00%',
                    '',
                    date_format(concat(ro.refer_date, ' ', ro.refer_time),'%Y-%m-%d %H:%i:%s')
                ) as DATETIME_REFER,
                if (
                    sp.provis_code is null 
                        or sp.provis_code = '',
                    '00100',
                    sp.provis_code
                ) as CLINIC_REFER,
                ro.refer_hospcode as HOSP_DESTINATION,
                concat('CC:',s.cc,' HPI:',s.hpi,' PMH:',s.pmh) as CHIEFCOMP,
                '' as PHYSICALEXAM,
                ro.pre_diagnosis as DIAGFIRST,
                ro.pre_diagnosis as DIAGLAST,
                ro.ptstatus_text as PSTATUS,
                (select case e.er_pt_type 
                    when '2' then '2' 
                    when '1' then '3' 
                else 
                    '1' 
                end
                ) as PTYPE,
                CASE WHEN e.er_emergency_level_id IS NULL THEN '5' ELSE e.er_emergency_level_id END as EMERGENCY,
                '99' as PTYPEDIS,
                if(
                    ro.refer_cause = '1' 
                        or ro.refer_cause = '2' ,
                    ro.refer_cause,
                    '1'
                ) as CAUSEOUT,
                ro.request_text as REQUEST,
                ro.doctor as PROVIDER,
                if(
                    concat(o.vstdate, ' ', o.vsttime) is null 
                        or trim(concat(o.vstdate, ' ', o.vsttime)) = '' 
                        or concat(o.vstdate, ' ', o.vsttime) like '0000-00-00%',
                    '',
                    date_format(concat(o.vstdate, ' ', o.vsttime),'%Y-%m-%d %H:%i:%s')
                ) as D_UPDATE 

            from
                referout ro 
                left join patient pt on pt.hn = ro.hn 
                left join person ps on ps.cid = pt.cid 
                left join ovst o on o.vn = ro.vn or o.an=ro.vn
                left join ipt i on i.an = o.an 
                left join ovst_seq os on os.vn = o.vn
                left join spclty sp on sp.spclty = ro.spclty 
                left join opdscreen s on s.vn = o.vn 
                left join er_regist e on e.vn = o.vn 

            where
                ${columnName}='${searchNo}'
                and ro.refer_hospcode!='' and !isnull(ro.refer_hospcode)
            `;
    const result = await db.raw(sql);
    return result[0];
  }

  getClinicalRefer(db, referNo, hospCode = hisHospcode) {
    return db('view_clinical_refer')
      .select(db.raw('"' + hisHospcode + '" as hospcode'))
      .select('*')
      .where('refer_no', "=", referNo)
      .limit(maxLimit);
  }

  getInvestigationRefer(db, referNo, hospCode = hisHospcode) {
    return db('view_investigation_refer')
      .select(db.raw('"' + hisHospcode + '" as hospcode'))
      .select('*')
      .where('refer_no', "=", referNo)
      .limit(maxLimit);
  }

  async getCareRefer(db: Knex, referNo, hospCode = hisHospcode) {
    const sql = `
            select 
                (select hospitalcode from opdconfig) as hospcode,
                ro.refer_number as referid,
                concat((select hospitalcode from opdconfig),ro.refer_number ) as referid_province,
                '' as caretype,
                if(
                    concat(ro.refer_date, ' ', ro.refer_time) is null 
                        or trim(concat(ro.refer_date, ' ', ro.refer_time)) = '' 
                        or concat(ro.refer_date, ' ', ro.refer_time) like '0000-00-00%',
                    '',
                    date_format(concat(ro.refer_date, ' ', ro.refer_time),'%Y-%m-%d %H:%i:%s')
                ) as d_update 
                
            from
                referout ro 
            where 
                ro.refer_number = '${referNo}'
            `;
    const result = await db.raw(sql);
    return result[0];
  }

  getReferResult(db: Knex, visitDate: string, hospCode = hisHospcode) {
    visitDate = dayjs(visitDate).format('YYYY-MM-DD');
    return db('referin')
      .leftJoin('patient', 'referin.hn', 'patient.hn')
      .leftJoin('ovst', 'referin.vn', 'ovst.vn')
      .leftJoin('refer_reply', 'referin.vn', 'refer_reply.vn')
      .leftJoin('doctor', 'ovst.doctor', 'doctor.code')
      .select(db.raw(`? as HOSPCODE`, hisHospcode))
      .select('referin.refer_hospcode as HOSP_SOURCE',
        'patient.cid as CID_IN',
        'referin.hn as PID_IN', 'referin.vn as SEQ_IN', 'referin.docno as REFERID',
        'referin.refer_date as DATETIME_REFER', 'referin.icd10 as detail',
        'ovst.doctor as dr', 'doctor.licenseno as provider',
        'refer_reply.diagnosis_text as reply_diagnostic',
        'refer_reply.advice_text as reply_recommend')
      .select(db.raw(`case when referin.referin_number IS NOT NULL AND referin.referin_number !='' AND referin.referin_number !='-' then referin.referin_number else concat('${hisHospcode}-',referin.docno) end as REFERID_SOURCE`))
      .select(db.raw(`concat(refer_reply.reply_date, ' ',refer_reply.reply_time) as reply_date`))
      .select(db.raw(`'' as AN_IN, concat(referin.refer_hospcode,referin.referin_number) as REFERID_PROVINCE`))
      .select(db.raw(`concat(ovst.vstdate, ' ',ovst.vsttime) as DATETIME_IN, '1' as REFER_RESULT`))
      .select(db.raw(`concat(ovst.vstdate, ' ',ovst.vsttime) as D_UPDATE`))
      .where(db.raw(`(referin.refer_date=? or referin.date_in=?)`, [visitDate, visitDate]))
      .where(db.raw('length(referin.refer_hospcode) IN (5,9)'))
      .whereNotNull('referin.vn')
      .whereNotNull('patient.hn')
      .limit(maxLimit);
  }

  async getProvider(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    columnName = columnName === 'licenseNo' ? 'd.code' : columnName;
    columnName = columnName === 'cid' ? 'd.cid' : columnName;
    const sql = `
            select 
                (select hospitalcode from opdconfig) as hospcode,
                d.code as provider,
                d.licenseno as registerno,
                d.council_code as council,
                d.cid as cid,
                CASE WHEN p2.provis_pname_long_name IS NULL THEN d.pname ELSE p2.provis_pname_long_name END as prename,
                CASE WHEN p.fname IS NULL THEN d.fname ELSE p.fname END as name,
                CASE WHEN p.lname IS NULL THEN d.lname ELSE p.lname END as lname,
                d.sex as sex,	
                if(p.birthday is null or trim(p.birthday )='' or p.birthday   like '0000-00-00%','',date_format(p.birthday,'%Y-%m-%d')) as  birth,
                d.provider_type_code as providertype,
                if( d.start_date is null or trim(d.start_date)='' or d.start_date like '0000-00-00%','',date_format(d.start_date,'%Y-%m-%d')) as startdate,
                if( d.finish_date is null or trim(d.finish_date)='' or d.finish_date like '0000-00-00%','',date_format(d.finish_date,'%Y-%m-%d')) as outdate,
                d.move_from_hospcode as movefrom,
                d.move_to_hospcode as  moveto,
                if(d.update_datetime is null or trim(d.update_datetime)='' or d.update_datetime like '0000-00-00%','',date_format(d.update_datetime,'%Y-%m-%d %H:%i:%s') ) as d_update
            from 
                doctor d 
                left join patient p on d.cid = p.cid
                left join pname pn on pn.name = p.pname
                left join provis_pname p2 on p2.provis_pname_code = pn.provis_code
            where
                ${columnName}='${searchNo}'
            `;
    const result = await db.raw(sql);
    return result[0];
  }

  getProviderDr(db: Knex, drList: any[]) {
    return db('doctor as d')
      .leftJoin('patient as p', 'd.cid', 'p.cid')
      .leftJoin('pname as pn', 'pn.name', 'p.pname')
      .leftJoin('provis_pname as p2', 'p2.provis_pname_code', 'pn.provis_code')
      .select(db.raw(`
                (select hospitalcode from opdconfig) as hospcode,
                d.code as provider,
                d.licenseno as registerno,
                d.council_code as council,
                d.cid as cid,
                CASE WHEN p2.provis_pname_long_name IS NULL THEN d.pname ELSE p2.provis_pname_long_name END as prename,
                CASE WHEN p.fname IS NULL THEN d.fname ELSE p.fname END as name,
                CASE WHEN p.lname IS NULL THEN d.lname ELSE p.lname END as lname,
                d.sex as sex,	
                if(p.birthday is null or trim(p.birthday )='' or p.birthday   like '0000-00-00%','',date_format(p.birthday,'%Y-%m-%d')) as  birth,
                d.provider_type_code as providertype,
                if( d.start_date is null or trim(d.start_date)='' or d.start_date like '0000-00-00%','',date_format(d.start_date,'%Y-%m-%d')) as startdate,
                if( d.finish_date is null or trim(d.finish_date)='' or d.finish_date like '0000-00-00%','',date_format(d.finish_date,'%Y-%m-%d')) as outdate,
                d.move_from_hospcode as movefrom,
                d.move_to_hospcode as  moveto,
                if(d.update_datetime is null or trim(d.update_datetime)='' or d.update_datetime like '0000-00-00%','',date_format(d.update_datetime,'%Y-%m-%d %H:%i:%s') ) as d_update`))
      .whereIn('d.code', drList);
  }

  getData(db, tableName, columnName, searchNo, hospCode = hisHospcode) {
    return db(tableName)
      .select(db.raw('"' + hisHospcode + '" as hospcode'))
      .select('*')
      .where(columnName, "=", searchNo)
      .limit(maxLimit);
  }

  // Report Zone
  sumReferOut(db: Knex, dateStart: any, dateEnd: any) {
    return db('referout as r')
      .select('r.refer_date')
      .count('r.vn as cases')
      .whereNotNull('r.vn')
      .whereBetween('r.refer_date', [dateStart, dateEnd])
      .where('r.refer_hospcode', '!=', "")
      .whereNotNull('r.refer_hospcode')
      .where('r.refer_hospcode', '!=', hisHospcode)
      .groupBy('r.refer_date')
      .orderBy('r.refer_date');
  }

  sumReferIn(db: Knex, dateStart: any, dateEnd: any) {
    return db('referin')
      .leftJoin('ovst', 'referin.vn', 'ovst.vn')
      .select('referin.refer_date')
      .count('referin.vn as cases')
      .whereBetween('referin.refer_date', [dateStart, dateEnd])
      .where('referin.refer_hospcode', '!=', hisHospcode)
      .whereNotNull('referin.refer_hospcode')
      .whereNotNull('referin.vn')
      .whereNotNull('ovst.vn')
      .groupBy('referin.refer_date');
  }

  // MOPH ERP ========================================================

  countBedNo(db: Knex) {
    return db('bedno').count('bedno.bedno as total_bed')
      .leftJoin('roomno', 'bedno.roomno', 'roomno.roomno')
      .leftJoin('ward', 'roomno.ward', 'ward.ward')
      .where('ward.ward_active', 'Y').first();
  }
  async getBedNo(db: Knex, bedno: any = null, start = -1, limit: number = 1000) {
    let sql = db('bedno')
      .leftJoin('roomno', 'bedno.roomno', 'roomno.roomno')
      .leftJoin('ward', 'roomno.ward', 'ward.ward')
      .leftJoin('bedtype', 'bedno.bedtype', 'bedtype.bedtype')
      .leftJoin('bed_status_type as status', 'bedno.bed_status_type_id', 'status.bed_status_type_id')
      .select('bedno.bedno', 'bedno.bedtype', 'bedtype.name as bedtype_name', 'bedno.roomno',
        'roomno.ward as wardcode', 'ward.name as wardname', 'bedno.export_code as std_code',
        'bedno.bed_status_type_id', 'status.bed_status_type_name',
        db.raw("CASE WHEN ward.ward_active !='Y' OR status.is_available !='Y' THEN 0 ELSE 1 END as isactive"),
        db.raw(`
                    CASE 
                        WHEN LOWER(bedtype.name) LIKE '%พิเศษ%' THEN 'S'
                        WHEN LOWER(bedtype.name) LIKE '%icu%' THEN 'ICU'
                        WHEN LOWER(bedtype.name) LIKE '%ห้องคลอด%' OR LOWER(bedtype.name) LIKE '%รอคลอด%' THEN 'LR'
                        WHEN LOWER(bedtype.name) LIKE '%Home Ward%' THEN 'HW'
                        ELSE 'N'
                    END as bed_type
                `)
      );
    if (bedno) {
      sql = sql.where('bedno.bedno', bedno);
    }
    if (start >= 0) {
      sql = sql.offset(start).limit(limit);
    }
    return sql
      .where('bedno.bedno', '!=', '')
      .whereNotNull('bedno.bedno')
      .where('roomno.ward', '!=', '')
      .whereNotNull('roomno.ward')
      .orderBy('bedno.bedno');
  }

  concurrentIPDByWard_(db: Knex, date: any) {
    const dateStart = dayjs(date).locale('th').startOf('hour').format('YYYY-MM-DD HH:mm:ss');
    const dateEnd = dayjs(date).locale('th').endOf('hour').format('YYYY-MM-DD HH:mm:ss');

    const clientType = db.client.config.client;
    let sql = db('ipt')
      .leftJoin('iptadm', 'ipt.an', 'iptadm.an')
      .leftJoin('ward', 'ipt.ward', 'ward.ward')
      .leftJoin('bedno', 'iptadm.bedno', 'bedno.bedno')
      .select('ipt.ward as wardcode', 'ward.name as wardname');

    // Helper สำหรับ datetime concatenation แบบ cross-database
    const getDatetimeExpr = (dateCol: string, timeCol: string): any => {
      switch (clientType) {
        case 'pg':
        case 'postgres':
        case 'postgresql':
          return db.raw(`${dateCol}::text || ' ' || ${timeCol}::text`);
        case 'mssql':
          return db.raw(`CAST(${dateCol} AS VARCHAR) + ' ' + CAST(${timeCol} AS VARCHAR)`);
        case 'oracledb':
          return db.raw(`${dateCol} || ' ' || ${timeCol}`);
        default:
          return db.raw(`CONCAT(${dateCol}, ' ', ${timeCol})`);
      }
    };

    // สร้าง datetime expression ตาม DB type
    const regdatetime = getDatetimeExpr('ipt.regdate', 'ipt.regtime');
    const dchdatetime = getDatetimeExpr('ipt.dchdate', 'ipt.dchtime');

    sql = sql.select(
      db.raw(`SUM(CASE WHEN ${regdatetime.sql} BETWEEN ? AND ? THEN 1 ELSE 0 END) AS new_case`, [dateStart, dateEnd]),
      db.raw(`SUM(CASE WHEN ${dchdatetime.sql} BETWEEN ? AND ? THEN 1 ELSE 0 END) AS discharge`, [dateStart, dateEnd]),
      db.raw(`SUM(CASE WHEN ${dchdatetime.sql} BETWEEN ? AND ? AND ipt.dchstts IN (?, ?) THEN 1 ELSE 0 END) AS death`, [dateStart, dateEnd, '08', '09']),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='2' THEN 1 ELSE 0 END) AS icu`),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='3' THEN 1 ELSE 0 END) AS semi`),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='4' THEN 1 ELSE 0 END) AS stroke`),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='5' THEN 1 ELSE 0 END) AS burn`),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,3) IN ('601','602') THEN 1 ELSE 0 END) AS imc`),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,3)='604' THEN 1 ELSE 0 END) AS minithanyaruk`),
      db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,3)='607' THEN 1 ELSE 0 END) AS homeward`))
      .count('ipt.regdate as cases')
      .whereRaw(`${regdatetime.sql} <= ?`, dateStart)
      .whereRaw(`(ipt.dchdate IS NULL OR ${dchdatetime.sql} BETWEEN ? AND ?)`, [dateStart, dateEnd]);

    sql = sql.whereNotNull('ipt.ward')
      .whereNot('ipt.ward', '')
      .where("ward.ward_active", "Y");
    return sql.groupBy(['ipt.ward', 'ward.name']).orderBy('ipt.ward');
  }
  concurrentIPDByWard(db: Knex, date: any) {
    try {
      // ===== 1. เตรียมช่วงเวลา (1 ชั่วโมง) =====
      const dateStart = dayjs(date)
        .locale('th')
        .startOf('hour')
        .format('YYYY-MM-DD HH:mm:ss');

      const dateEnd = dayjs(date)
        .locale('th')
        .endOf('hour')
        .format('YYYY-MM-DD HH:mm:ss');

      // ===== 2. เตรียม datetime expression (รองรับหลาย DB) =====
      const regdatetime = getDatetimeExpr(db, 'regdate', 'regtime');
      const dchdatetime = getDatetimeExpr(db, 'dchdate', 'dchtime');

      // ===== 3. base query : เตรียม care_code (คิดครั้งเดียวต่อ row) =====
      const base = db('ipt')
        .leftJoin('iptadm', 'ipt.an', 'iptadm.an')
        .leftJoin('ward', 'ipt.ward', 'ward.ward')
        .leftJoin('bedno', 'iptadm.bedno', 'bedno.bedno')
        .select(
          'ipt.ward as wardcode',
          'ward.name as wardname',

          // care_code = 3 หลักเสมอ
          db.raw(`
          COALESCE(
            SUBSTRING(bedno.export_code,4,3),
            SUBSTRING(ward.ward_export_code,4,3),
            ''
          ) AS care_code
        `),

          // fields ที่ใช้คำนวณ
          'ipt.regdate',
          'ipt.regtime',
          'ipt.dchdate',
          'ipt.dchtime',
          'ipt.dchstts'
        )
        .whereNotNull('ipt.ward')
        .whereNot('ipt.ward', '')
        .where('ward.ward_active', 'Y');

      // ===== 4. query หลัก : นับผลลัพธ์ =====
      const sql = db
        .from(base.as('x'))
        .select(
          'wardcode',
          'wardname',

          // --- case movement ---
          db.raw(
            `SUM(CASE WHEN ${regdatetime.sql} BETWEEN ? AND ? THEN 1 ELSE 0 END) AS new_case`,
            [dateStart, dateEnd]
          ),

          db.raw(
            `SUM(CASE WHEN ${dchdatetime.sql} BETWEEN ? AND ? THEN 1 ELSE 0 END) AS discharge`,
            [dateStart, dateEnd]
          ),

          db.raw(
            `SUM(
            CASE 
              WHEN ${dchdatetime.sql} BETWEEN ? AND ?
                   AND dchstts IN (?, ?)
              THEN 1 ELSE 0 
            END
          ) AS death`,
            [dateStart, dateEnd, '08', '09']
          ),

          // --- ward / care type ---
          db.raw(`SUM(CASE WHEN LEFT(care_code,1)='2' THEN 1 ELSE 0 END) AS icu`),
          db.raw(`SUM(CASE WHEN LEFT(care_code,1)='3' THEN 1 ELSE 0 END) AS semi`),
          db.raw(`SUM(CASE WHEN LEFT(care_code,1)='4' THEN 1 ELSE 0 END) AS stroke`),
          db.raw(`SUM(CASE WHEN LEFT(care_code,1)='5' THEN 1 ELSE 0 END) AS burn`),

          db.raw(`SUM(CASE WHEN care_code IN ('601','602') THEN 1 ELSE 0 END) AS imc`),
          db.raw(`SUM(CASE WHEN care_code='604' THEN 1 ELSE 0 END) AS minithanyaruk`),
          db.raw(`SUM(CASE WHEN care_code='607' THEN 1 ELSE 0 END) AS homeward`)
        )
        .count('* as cases')
        .whereRaw(`${regdatetime.sql} <= ?`, [dateStart])
        .whereRaw(
          `(dchdate IS NULL OR ${dchdatetime.sql} BETWEEN ? AND ?)`,
          [dateStart, dateEnd]
        )
        .groupBy(['wardcode', 'wardname'])
        .orderBy('wardcode');

      return sql;
    } catch (error) {
      throw error;
    }
  }

  concurrentIPDByClinic(db: Knex, date: any) {
    let sql = db('ipt')
      .leftJoin('iptadm', 'ipt.an', 'iptadm.an')
      .leftJoin('ward', 'ipt.ward', 'ward.ward')
      .leftJoin('bedno', 'iptadm.bedno', 'bedno.bedno')
      .leftJoin('spclty as clinic', 'ipt.spclty', 'clinic.spclty')
      .select('ipt.spclty as cliniccode', 'clinic.name as clinicname',
        db.raw('? as date', [date]),
        db.raw('SUM(CASE WHEN ipt.regdate = ? THEN 1 ELSE 0 END) AS new_case', [date]),
        db.raw('SUM(CASE WHEN ipt.dchdate = ? THEN 1 ELSE 0 END) AS discharge', [date]),
        db.raw('SUM(CASE WHEN ipt.dchstts IN ("08","09") THEN 1 ELSE 0 END) AS death'),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='2' THEN 1 ELSE 0 END) AS icu`),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='3' THEN 1 ELSE 0 END) AS semi`),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='4' THEN 1 ELSE 0 END) AS stroke`),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,1)='5' THEN 1 ELSE 0 END) AS burn`),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,3) IN ('601','602') THEN 1 ELSE 0 END) AS imc`),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,3)='604' THEN 1 ELSE 0 END) AS minithanyaruk`),
        db.raw(`SUM(CASE WHEN SUBSTRING(bedno.export_code,4,3)='607' THEN 1 ELSE 0 END) AS homeward`))
      .count('ipt.regdate as cases')
      .where('ipt.regdate', '<=', date)
      .whereRaw('ipt.spclty is not null and ipt.spclty!= ""')
      .andWhere(function () {
        this.whereNull('ipt.dchdate').orWhere('ipt.dchdate', '>=', date);
      });
    return sql.where("ward.ward_active", "Y")
      .groupBy(['ipt.spclty', 'clinic.name'])
      .orderBy('ipt.spclty');
  }
  sumOpdVisitByClinic(db: Knex, date: any) {
    let sql = db('ovst')
      .leftJoin('spclty', 'ovst.spclty', 'spclty.spclty')
      .select('ovst.vstdate as date', 'spclty.nhso_code as cliniccode',
        db.raw('SUM(CASE WHEN an IS NULL or an=\'\' THEN 0 ELSE 1 END) AS admit'))
      .count('ovst.vstdate as cases')
      .where('ovst.vstdate', date);
    return sql.groupBy(['ovst.vstdate', 'spclty.nhso_code'])
      .orderBy('spclty.nhso_code');
  }

  async getVisitForMophAlert(db: Knex, date: any, isRowCount: boolean = false, start = -1, limit: number = 1000) {
    date = dayjs(date).locale('th').format('YYYY-MM-DD');
    if (isRowCount) {
      return db('ovst').where('ovst.vstdate', date).count('ovst.vn as row_count').first();
    } else {
      let sql = db('ovst')
        .leftJoin('patient as p', 'p.hn', 'ovst.hn')
        .leftJoin('ovstost as ot', 'ovst.ovstost', 'ot.ovstost')
        .leftJoin('kskdepartment as d', 'ovst.main_dep', 'd.depcode')
        .select('ovst.hn', 'ovst.vn', 'p.cid',
          db.raw(`? as department_type`, ['OPD']),
          'ovst.main_dep as department_code',
          'd.department as department_name',
          'ovst.vstdate as date_service',
          'ovst.vsttime as time_service',
          'ot.name as service_status', 'ot.name as service_status_name')
        .where('ovst.vstdate', date);
      if (start >= 0) {
        sql = sql.offset(start).limit(limit);
      }
      const rows = await sql;
      return rows.filter((row) => {
        return row.service_status_name && (row.service_status_name.includes('ตรวจแล้ว') || row.service_status_name.includes('รอรับยา'));
      });
    }
  }

  async opdVisitTime_old(db: Knex, visitNo: any) {
    if (!visitNo || !Array.isArray(visitNo)) {
      return [];
    }

    // ข้อมูลการส่งตรวจ -------------------------------------------------------------
    let opdVS = await db('opdscreen_bp')
      .select('vn', 'screen_date', 'screen_time')
      .whereIn('vn', visitNo)
      .whereNotNull('screen_date')
      .whereNotNull('screen_time')
      .orderBy('vn');
    opdVS = opdVS.map((row) => {
      row.stage_code = 'SCR';
      row.time_start = dayjs(row.screen_date).format('YYYY-MM-DD') + ' ' + row.screen_time;
      row.time_end = null;
      return row;
    });

    // ข้อมูลการรักษาของแพทย์
    let drTime = await db('ovst_service_time as s')
      .leftJoin('doctor as d', 's.doctor', 'd.code')
      .leftJoin('provider_type', 'd.provider_type_code', 'provider_type.provider_type_code')
      .select('s.vn', 's.ovst_service_time_id', 's.doctor', 's.depcode',
        's.service_begin_datetime as doctor_started_at',
        's.service_end_datetime as doctor_finished_at',
        'd.licenseno as reference_code', 'd.cid', 'd.provider_type_code',
        'provider_type.provider_type_name'
      )
      .whereIn('s.vn', visitNo)
      .andWhere('s.ovst_service_time_type_code', 'OPD-DOCTOR')
      .orderBy(['s.service_begin_datetime', 's.ovst_service_time_id']);
    drTime = drTime.map((row) => {
      row.stage_code = 'PE';
      const provider_type_code = row.provider_type_code || '';
      row.reference_type = provider_type_code.startsWith('01') ? 'DR' :
        provider_type_code.startsWith('02') ? 'DENT' :
          provider_type_code.startsWith('03') ? 'NURSE' : 'LIC';
      row.time_start = row.doctor_started_at ? dayjs(row.doctor_started_at).format('YYYY-MM-DD HH:mm:ss') : null;
      row.time_end = row.doctor_finished_at ? dayjs(row.doctor_finished_at).format('YYYY-MM-DD HH:mm:ss') : null;
      return row;
    });


    // Service Time ตารางรวม --------------------------------------------------
    let result = await db('ovst_service_time as v')
      .leftJoin('kskdepartment as dep', 'v.depcode', 'dep.depcode')
      .select('v.*', 'dep.department')
      .whereIn('vn', visitNo)
      .orderBy('service_end_datetime', 'desc');
    let serviceTime = result.map((item: any) => {
      return {
        vn: item.vn,
        stage_code: 'SERVICE',
        clinic_code: item.depcode,
        clinic_name: item.department,
        time_start: item.service_begin_datetime,
        time_end: item.service_end_datetime
      }
    });

    // การจ่ายยา -------------------------------------------------------------
    let rxWaitMinutes = await db('ovst as v')
      .leftJoin('rx_stat as r', 'r.vn', 'v.vn')
      .leftJoin(
        db('ovst_service_time')
          .select('vn')
          .count('* as rx_entry_count')
          .min('service_begin_datetime as rx_entry_at')
          .whereIn('vn', visitNo)
          .andWhere('ovst_service_time_type_code', 'OPD-RX-ENTRY')
          .groupBy('vn')
          .as('q'),
        'q.vn',
        'v.vn'
      )
      .select(
        'v.vn',
        'q.rx_entry_count',
        db.raw('CASE WHEN q.rx_entry_count = 1 THEN q.rx_entry_at END AS rx_entry_at'),
        'r.review_start_datetime as review_start_at',
        'r.dispense_datetime as dispense_at',
        db.raw(`CASE
                 WHEN q.rx_entry_count = 1
                  AND r.dispense_datetime >= q.rx_entry_at
                 THEN ROUND(
                     TIMESTAMPDIFF(SECOND, q.rx_entry_at, r.dispense_datetime) / 60.0,
                     2
                 )
               END AS rx_wait_minutes`)
      )
      .whereIn('v.vn', visitNo);
    let drugTime = rxWaitMinutes.map(row => ({
      vn: row.vn,
      stage_code: 'DRUG',
      order_time: row?.rx_entry_at || null,
      time_start: row?.review_start_at || row?.rx_entry_at,
      time_end: row.dispense_at,
      rx_wait_minutes: row.rx_wait_minutes
    }));

    // x-ray, lab -------------------------------------------------------------
    let investRsult = await db('lab_head')
      .select(
        'vn',
        db.raw(`? AS service_type`, ['LAB']),
        'lab_order_number AS source_id',
        db.raw(`TIMESTAMP(order_date, order_time) AS requested_at`),
        db.raw(`TIMESTAMP(receive_date, receive_time) AS accepted_at`),
        db.raw(`NULL AS performed_at`),
        db.raw(`TIMESTAMP(report_date, report_time) AS reported_at`)
      )
      .whereIn('vn', visitNo)
      .unionAll(function () {
        this.select(
          'vn',
          db.raw(`? AS service_type`, ['XRAY']),
          'xn AS source_id',
          db.raw(`TIMESTAMP(request_date, request_time) AS requested_at`),
          db.raw(`TIMESTAMP(accept_date, accept_time) AS accepted_at`),
          db.raw(`TIMESTAMP(examined_date, examined_time) AS performed_at`),
          db.raw(`TIMESTAMP(report_date, report_time) AS reported_at`)
        )
          .from('xray_report')
          .whereIn('vn', visitNo);
      })
      .unionAll(function () {
        this.select(
          'vn',
          db.raw(`? AS service_type`, ['XRAY']),
          'ekg_request_id AS source_id',
          db.raw(`TIMESTAMP(ekg_request_date, ekg_request_time) AS requested_at`),
          db.raw(`NULL AS accepted_at`),
          db.raw(`NULL AS performed_at`),
          db.raw(`TIMESTAMP(ekg_report_date, ekg_report_time) AS reported_at`)
        )
          .from('ekg_request')
          .whereIn('vn', visitNo);
      })
      .unionAll(function () {
        this.select(
          'vn',
          db.raw(`? AS service_type`, ['CONS']),
          'consult_id AS source_id',
          db.raw(`TIMESTAMP(consult_date, consult_time) AS requested_at`),
          db.raw(`NULL AS accepted_at`),
          db.raw(`NULL AS performed_at`),
          db.raw(`TIMESTAMP(reply_date, reply_time) AS reported_at`)
        )
          .from('doctor_consult')
          .whereIn('vn', visitNo);
      })
      .unionAll(function () {
        this.select(
          'vn',
          db.raw(`? AS service_type`, ['CONS']),
          'refer_consult_id AS source_id',
          db.raw(`ask_datetime AS requested_at`),
          db.raw(`NULL AS accepted_at`),
          db.raw(`NULL AS performed_at`),
          db.raw(`answer_datetime AS reported_at`)
        )
          .from('refer_consult')
          .whereIn('vn', visitNo);
      });
    const investTime = investRsult.map((row) => {
      row.time_start = row.requested_at || row.performed_at || row.reported_at || null;
      row.time_end = row.reported_at || null;
      row.time_check = row.time_end || row.time_start || null;
      return row;
    })

    // billing / cash -------------------------------------------------------------
    let cashResult = await db('rcpt_print as r')
      .leftJoin('rcpt_abort as a', 'a.rcpno', 'r.rcpno')
      .select(
        'r.vn',
        'r.finance_number',
        'r.rcpno',
        db.raw(`COALESCE(r.bill_date_time, TIMESTAMP(r.bill_date, r.bill_time)) AS receipt_issued_at`),
        'r.last_print_datetime',
        'r.print_count',
        'r.finance_pay_type_id',
        'r.cash_amount',
        'r.qr_amount',
        'r.credit_card_amount',
        'r.status',
        'r.cancel_of_finance_number',
        db.raw(`(a.rcpno IS NOT NULL) AS has_abort_record`)
      )
      .whereIn('r.vn', visitNo)
      .orderBy(['receipt_issued_at', 'r.finance_number']);
    let billingData = cashResult.map((row) => {
      row.service_type = 'CASH';
      row.time_start = row.receipt_issued_at || null;
      row.time_end = row.receipt_issued_at || null;
      return row;
    });


    // รวมข้อมูลทั้งหมด -------------------------------------------------------------
    let data = [...serviceTime, ...opdVS, ...drTime, ...drugTime, ...investTime, ...billingData];
    data = data.map((row) => {
      row.time_check = row.time_end || row.time_start || null;
      return row;
    })
      .filter((row) => row.time_check !== null)
      .sort((a, b) => (a.time_check > b.time_check ? 1 : -1));
    return data;
  }
  async opdVisitTime(db: Knex, visitNo: any) {
    if (!visitNo || !Array.isArray(visitNo) || visitNo.length === 0) {
      return [];
    }

    // 1) SERVICE : เข้า-ออกแต่ละห้อง (ptdepart)
    const serviceQuery = db('ptdepart as p')
      .join('vn_list as vl', 'vl.vn', 'p.vn')
      .leftJoin('kskdepartment as dep', 'dep.depcode', 'p.depcode')
      .select(
        'p.vn',
        db.raw(`'SERVICE' AS stage_code`),
        'p.outdepcode AS ref_id',
        'p.depcode AS clinic_code',
        'dep.department AS clinic_name',
        db.raw(`NULL AS doctor`),
        db.raw(`NULL AS reference_type`),
        db.raw(`NULL AS reference_code`),
        db.raw(`TIMESTAMP(vl.vstdate, p.intime) AS time_start`),
        db.raw(`TIMESTAMP(COALESCE(p.outdate, vl.vstdate), p.outtime) AS time_end`),
        db.raw(`NULL AS rx_wait_minutes`)
      );

    // 2) SCR : คัดกรอง / วัดความดัน
    const screenQuery = db('opdscreen_bp as s')
      .select(
        's.vn',
        db.raw(`'SCR'`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`TIMESTAMP(s.screen_date, s.screen_time)`),
        db.raw(`NULL`),
        db.raw(`NULL`)
      )
      .whereIn('s.vn', visitNo)
      .whereNotNull('s.screen_date')
      .whereNotNull('s.screen_time');

    // 3) PE : ตรวจรักษา (service_time)
    const peQuery = db('service_time as st')
      .join('vn_list as vl', 'vl.vn', 'st.vn')
      .join('ovst as o', 'o.vn', 'st.vn')
      .leftJoin('kskdepartment as dep', 'dep.depcode', 'st.service5_dep')
      .joinRaw(`LEFT JOIN doctor doc ON doc.code = COALESCE(
                  NULLIF(o.doctor, ''),
                  (SELECT d.doctor FROM ovstdiag d
                    WHERE d.vn = st.vn AND d.diagtype = '1' LIMIT 1))`)
      .select(
        'st.vn',
        db.raw(`'PE'`),
        db.raw(`NULL`),
        'st.service5_dep',
        'dep.department',
        'doc.code',
        db.raw(`CASE
                  WHEN doc.code IS NULL                  THEN NULL
                  WHEN doc.provider_type_code LIKE '01%' THEN 'DR'
                  WHEN doc.provider_type_code LIKE '02%' THEN 'DENT'
                  WHEN doc.provider_type_code LIKE '03%' THEN 'NURSE'
                  ELSE 'LIC'
                END`),
        'doc.licenseno',
        db.raw(`TIMESTAMP(vl.vstdate, st.service5)`),
        db.raw(`TIMESTAMP(vl.vstdate, st.service12)`),
        db.raw(`NULL`)
      )
      .where((w) => w.whereNotNull('st.service5').orWhereNotNull('st.service12'));

    // 4) DRUG : คิวจ่ายยา (ovst_queue_server_drug)
    // การจ่ายยา -------------------------------------------------------------
    let rxWaitMinutes = await db
      .from(
        db('ovst as o')
          .innerJoin('rx_operator as rx', 'rx.vn', 'o.vn')
          .leftJoin('service_time as s', 's.vn', 'o.vn')
          .select(
            'o.vn',
            // เวลาปริ้นสติ๊กเกอร์ยา (rx_operator หรือ service_time.service6)
            db.raw(`COALESCE(MIN(CASE WHEN rx.print_count > 0 THEN rx.rx_time END), s.service6) AS print_sticker_time`),
            // เวลากดจ่ายยาเสร็จ (rx_operator.pay='Y' หรือ service_time.service16)
            db.raw(`COALESCE(MAX(CASE WHEN rx.pay = 'Y' THEN rx.rx_time END), s.service16) AS dispense_done_time`)
          )
          .whereIn('o.vn', visitNo)
          .groupBy('o.vn', 's.service6', 's.service16')
          .as('d')
      )
      .select(
        'd.vn',
        'd.print_sticker_time as rx_entry_at',
        'd.print_sticker_time as review_start_at',
        'd.dispense_done_time as dispense_at',
        // ระยะเวลารอจัด-จ่ายยา (นาที) ไม่ให้ติดลบ
        db.raw(`CASE
                 WHEN d.dispense_done_time >= d.print_sticker_time
                 THEN ROUND(
                     TIMESTAMPDIFF(SECOND, d.print_sticker_time, d.dispense_done_time) / 60.0,
                     1
                 )
               END AS rx_wait_minutes`)
      )
      .where((w) => w.whereNotNull('d.print_sticker_time').orWhereNotNull('d.dispense_done_time'));

    let drugTime = rxWaitMinutes.map(row => ({
      vn: row.vn,
      stage_code: 'DRUG',
      order_time: row?.rx_entry_at || null,
      time_start: row?.review_start_at || row?.rx_entry_at,
      time_end: row.dispense_at,
      rx_wait_minutes: row.rx_wait_minutes
    }));

    // 5.1) LAB
    const labQuery = db('lab_head as l')
      .select(
        'l.vn',
        db.raw(`'LAB'`),
        db.raw(`CAST(l.lab_order_number AS CHAR)`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`COALESCE(TIMESTAMP(l.order_date, l.order_time),
                         TIMESTAMP(l.report_date, l.report_time))`),
        db.raw(`TIMESTAMP(l.report_date, l.report_time)`),
        db.raw(`NULL`)
      )
      .whereIn('l.vn', visitNo);

    // 5.2) XRAY : จบ = เวลาถ่ายภาพ (examined); report_time ใช้เฉพาะเมื่อมีเวลาจริง
    const xrayQuery = db('xray_report as x')
      .select(
        'x.vn',
        db.raw(`'XRAY'`),
        db.raw(`CAST(x.xn AS CHAR)`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`COALESCE(TIMESTAMP(x.request_date, x.request_time),
                         TIMESTAMP(x.examined_date, x.examined_time),
                         TIMESTAMP(x.report_date, NULLIF(x.report_time, '00:00:00')))`),
        db.raw(`COALESCE(TIMESTAMP(x.examined_date, x.examined_time),
                         TIMESTAMP(x.report_date, NULLIF(x.report_time, '00:00:00')))`),
        db.raw(`NULL`)
      )
      .whereIn('x.vn', visitNo);

    // 5.3) EKG (ติดป้าย 'XRAY' เหมือนโค้ดเดิม)
    const ekgQuery = db('ekg_request as e')
      .select(
        'e.vn',
        db.raw(`'XRAY'`),
        db.raw(`CAST(e.ekg_request_id AS CHAR)`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`COALESCE(TIMESTAMP(e.ekg_request_date, e.ekg_request_time),
                         TIMESTAMP(e.ekg_report_date, e.ekg_report_time))`),
        db.raw(`TIMESTAMP(e.ekg_report_date, e.ekg_report_time)`),
        db.raw(`NULL`)
      )
      .whereIn('e.vn', visitNo);

    // 5.4) CONS : doctor_consult
    const consultQuery = db('doctor_consult as c')
      .select(
        'c.vn',
        db.raw(`'CONS'`),
        db.raw(`CAST(c.consult_id AS CHAR)`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`COALESCE(TIMESTAMP(c.consult_date, c.consult_time),
                         TIMESTAMP(c.reply_date, c.reply_time))`),
        db.raw(`TIMESTAMP(c.reply_date, c.reply_time)`),
        db.raw(`NULL`)
      )
      .whereIn('c.vn', visitNo);

    // 5.5) CONS : refer_consult
    const referConsultQuery = db('refer_consult as rc')
      .select(
        'rc.vn',
        db.raw(`'CONS'`),
        db.raw(`CAST(rc.refer_consult_id AS CHAR)`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`COALESCE(rc.ask_datetime, rc.answer_datetime)`),
        'rc.answer_datetime',
        db.raw(`NULL`)
      )
      .whereIn('rc.vn', visitNo);

    // 6) CASH : ออกใบเสร็จ (ไม่นับใบที่ยกเลิก)
    const cashQuery = db('rcpt_print as r')
      .select(
        'r.vn',
        db.raw(`'CASH'`),
        db.raw(`CAST(r.rcpno AS CHAR)`),
        db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`), db.raw(`NULL`),
        db.raw(`COALESCE(r.bill_date_time, TIMESTAMP(r.bill_date, r.bill_time))`),
        db.raw(`COALESCE(r.bill_date_time, TIMESTAMP(r.bill_date, r.bill_time))`),
        db.raw(`NULL`)
      )
      .whereIn('r.vn', visitNo)
      .whereRaw(`IFNULL(r.status, '') <> 'ABORT'`);

    const timeline = serviceQuery.unionAll([
      screenQuery, peQuery,
      labQuery, xrayQuery, ekgQuery, consultQuery, referConsultQuery,
      cashQuery
    ]);

    const rows = await db
      .with('vn_list', db('ovst').select('vn', 'vstdate').whereIn('vn', visitNo))
      .with('timeline', timeline)
      .select('t.*', db.raw(`COALESCE(t.time_end, t.time_start) AS time_check`))
      .from('timeline as t')
      .whereRaw(`COALESCE(t.time_end, t.time_start) IS NOT NULL`)
      .orderBy(['t.vn', 'time_check']);

    // แปลงวันเวลาเป็น string เวลาท้องถิ่น (Asia/Bangkok) ให้เหมือนรูปแบบเดิม
    const fmt = (value: any) => value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : null;
    return rows.map((row: any) => ({
      ...row,
      time_start: fmt(row.time_start),
      time_end: fmt(row.time_end),
      time_check: fmt(row.time_check),
    }));
  }
}
