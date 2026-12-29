import dayjs from '../../utils/dayjs';
import { Knex } from 'knex';
const maxLimit = 250;
let hisHospcode = process.env.HOSPCODE;

const hcode = process.env.HOSPCODE;
const dbName = process.env.HIS_DB_NAME;
const dbClient = process.env.HIS_DB_CLIENT;

export class HisMedical2020Model {
  async testConnect(db: Knex) {
    const row = await db('PT').select('HN').first();
    return { connection: row ? true : false };
  }

  getTableName(db: Knex) {
    if (dbClient === 'oracledb') {
      return db('ALL_TABLES')
        .where('OWNER', '=', dbName);
    } else {
      return db('information_schema.tables')
        .select('table_name')
        .where('table_schema', '=', dbName);
    }
  }

  // รหัสห้องตรวจ
  getDepartment(db: Knex, depCode: string = '', depName: string = '') {
    return [];
  }

  // รหัส Ward
  getWard(db: Knex, wardCode: string = '', wardName: string = '') {
    let sql = `
    SELECT
      '11320' AS hospcode,
      ward.code AS wardcode,
      ward.name AS wardname,
      '114100' AS std_code,

    CASE
    WHEN ward.code = '1' THEN 36
    WHEN ward.code = '10' THEN 15
    WHEN ward.code = '11' THEN 13
    WHEN ward.code = '12' THEN 35
    WHEN ward.code = '2' THEN 50
    WHEN ward.code = '3' THEN 5
    WHEN ward.code = '4' THEN 10
    WHEN ward.code = '6' THEN 10
    WHEN ward.code = '7' THEN 10
    WHEN ward.code = '8' THEN 20
    WHEN ward.code = '9' THEN 25
    WHEN ward.code = 'A6' THEN 60
    WHEN ward.code = 'A7' THEN 24
    WHEN ward.code = 'A8' THEN 24
    WHEN ward.code = 'CMT' THEN 5
    WHEN ward.code = 'M5' THEN 60
    WHEN ward.code = 'W5' THEN 50
    WHEN ward.code = 'VIP10' THEN 20
    END AS bed_normal,
      SUM(CASE WHEN room.ID_ROOM$TYPE = 3 THEN 1 ELSE 0 END) AS bed_special,
      SUM(CASE WHEN room.id IN (1348,1349) AND room.ID_ROOM$TYPE = 29 THEN 1 ELSE 0 END) AS bed_icu,
      0 AS bed_semi,
      SUM(CASE WHEN ward.id = 1822 AND room.ID_ROOM$TYPE = 18 THEN 1 ELSE 0 END) AS bed_stroke,
      0 AS bed_burn,
      0 AS bed_minithanyaruk,
      0 AS bed_extra,
      SUM(CASE WHEN ward.id = 1042 AND room.ID_ROOM$TYPE = 18 THEN 1 ELSE 0 END) AS lr,
      SUM(CASE WHEN room.ID_ROOM$TYPE = 32 THEN 1 ELSE 0 END) AS clip,
      0 AS imc,
      0 AS homeward,

      CASE WHEN ward.UNUSED = 'N' THEN 1 ELSE 0 END AS isactive

    FROM room
    LEFT JOIN ward ON room.ID_WARD$ = ward.ID
    LEFT JOIN bed ON bed.ID_ROOM$ = room.ID

    WHERE ward.name NOT LIKE '%(ไม่ใช้)%'
      AND ward.name NOT LIKE '%Cohort%'
      AND ward.name NOT LIKE '%Coward%'
      AND ward.name NOT LIKE '%ยกเลิก%'
      AND ward.name NOT LIKE '%สนาม%'
      AND ward.UNUSED = 'N'
  `;

    // Filter by wardCode
    if (wardCode) {
      sql += ` AND ward.code = '${wardCode}'`;
    }

    // Filter by wardName (ใช้ LIKE)
    if (wardName) {
      sql += ` AND ward.name LIKE '%${wardName}%'`;
    }

    sql += `
    GROUP BY
      '11320',
      ward.code,
      ward.name,
      '114100',
      CASE WHEN ward.UNUSED = 'N' THEN 1 ELSE 0 END
    ORDER BY ward.code
  `;

    return db.raw(sql);
  }


  // รายละเอียดแพทย์
  getDr(db: Knex, code: string, license_no: string) {
    return [];
  }

  getPerson1(db, columnName, searchText, hospCode = hcode) {
    let where: any = {};

    // mapping column input → column DB
    if (['hn', 'HN', 'pid', 'PID'].includes(columnName)) {
      where['HN'] = searchText;
    } else {
      columnName = columnName === 'cid' ? 'CID' : columnName;
      columnName = columnName === 'fname' ? 'fnme' : columnName;
      columnName = columnName === 'lname' ? 'lname' : columnName;
      where[columnName] = searchText;
    }

    return db('PT')
      .select(db.raw(`'${hospCode}' AS "HOSPCODE"`))
      .select('HN as hn', 'CID as cid')
      .select('pname as prename', 'fnme as fname', 'lname as lname')
      .select('BIRTHDAY as dob')
      .select(db.raw(`CASE WHEN ID_MATE$='F' THEN 2 ELSE 1 END AS sex`))
      .select('addpart as address')
      .select('"" as moo') // ไม่มีข้อมูล
      .select('"" as soi')
      .select('"" as road')
      .select('"" as addcode') // ไม่มีตำบล
      .select('HOMETEL as tel')
      .select('"" as zip')
      .select(db.raw(`'' as occupation`))
      .where(where)
      .limit(maxLimit);
  }


  // select รายชื่อเพื่อแสดงทะเบียน
  getReferOut(db: Knex, date: any, hospCode = hisHospcode, visitNo: string = null) {
    return [];
  }

  sumReferOut(db: Knex, dateStart: any, dateEnd: any) {
    return [];
  }

  getPerson(db: Knex, columnName, searchText, hospCode = hisHospcode) {
    return [];
  }

  getAddress(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    return [];
  }

  getService(db: Knex, columnName: string, searchText: any, hospCode = hisHospcode) {
    return [];
  }

  getDiagnosisOpd(db: Knex, visitno: string, hospCode = hisHospcode) {
    return [];
  }
  getDiagnosisOpdAccident(db: Knex, dateStart: any, dateEnd: any, hospCode = hisHospcode) {
    return [];
  }
  async getDiagnosisOpdVWXY(db: Knex, date: any) {
    return [];
  }
  async getDiagnosisSepsisOpd(db: Knex, dateStart: any, dateEnd: any) {
    return [];
  }
  async getDiagnosisSepsisIpd(db: Knex, dateStart: any, dateEnd: any) {
    return [];
  }

  getProcedureOpd(db: Knex, visitno: string, hospCode = hisHospcode) {
    return [];
  }

  getChargeOpd(db: Knex, visitNo: string, hospCode = hisHospcode) {
    return [];
  }

  getLabRequest(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    return [];
  }

  getLabResult(db: Knex, columnName, searchNo, referID = '', hospCode = hisHospcode) {
    return [];
  }

  getInvestigation(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    return [];
  }

  getDrugOpd(db: Knex, visitNo: string, hospCode = hisHospcode) {
    return [];
  }

  getAdmission(db: Knex, columnName: string, searchValue: any, hospCode = hisHospcode) {
    return [];
  }

  getDiagnosisIpd(db: Knex, columnName: string, searchNo: string, hospCode = hisHospcode) {
    return [];
  }
  getDiagnosisIpdAccident(db: Knex, dateStart: any, dateEnd: any, hospCode = hisHospcode) {
    return [];
  }

  getProcedureIpd(db: Knex, an, hospCode = hisHospcode) {
    return [];
  }

  getChargeIpd(db: Knex, an: string, hospCode = hisHospcode) {
    return [];
  }

  async getDrugIpd(db: Knex, an: string, hospCode = hisHospcode) {
    return [];
  }

  getAccident(db: Knex, visitNo: string, hospCode = hisHospcode) {
    return [];
  }

  getDrugAllergy(db: Knex, hn, hospCode = hisHospcode) {
    return [];
  }

  getAppointment(db: Knex, visitNo: string, hospCode = hisHospcode) {
    return [];
  }

  async getReferHistory(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    return [];
  }

  getClinicalRefer(db: Knex, referNo, hospCode = hisHospcode) {
    return [];
  }

  getInvestigationRefer(db: Knex, referNo, hospCode = hisHospcode) {
    return [];
  }

  getCareRefer(db: Knex, referNo, hospCode = hisHospcode) {
    return [];
  }

  getReferResult(db: Knex, visitDate, hospCode = hisHospcode) {
    return [];
  }
  getProviderDr(db: Knex, drList: any[]) {
    return [];
  }
  getProvider(db: Knex, columnName, searchNo, hospCode = hisHospcode) {
    return [];
  }

  getData(db: Knex, tableName, columnName, searchNo, hospCode = hisHospcode) {
    return [];
  }
  // Report zone
  sumReferIn(db: Knex, dateStart: any, dateEnd: any) {
    return [];
  }


  // MOPH ERP

  // นับจำนวน Ward ที่มีเตียง

  countBedNo(db: Knex) {
    return db('BED')
      .leftJoin('ROOM', 'BED.ID_ROOM$', 'ROOM.ID')
      .leftJoin('WARD', 'ROOM.ID_WARD$', 'WARD.ID')
      .where('BED.UNUSED', 'Y')
      .countDistinct('BED.BEDNO as total_bed')
      .first();
  }

  async getBedNo(db: Knex, bedno = null, start = -1, limit = 1000) {
    const query = db('BED')
      .select(
        'BED.BEDNO',
        db.raw('BED.BEDNO as bedname'),
        'ROOM.ROOMNO',
        'WARD.CODE as wardcode',
        db.raw(`'114100' as std_code`),
        db.raw(`1 as isactive`)
      )
      .leftJoin('ROOM', 'BED.ID_ROOM$', 'ROOM.ID')
      .leftJoin('WARD', 'ROOM.ID_WARD$', 'WARD.ID')
      .where('BED.UNUSED', 'Y')
      .groupBy(
        'BED.BEDNO',
        'ROOM.ROOMNO',
        'WARD.CODE',
        db.raw(`'114100'`)
      );

    if (bedno) {
      query.andWhere('BED.BEDNO', bedno);
    }

    if (start >= 0) query.offset(start);
    if (limit > 0) query.limit(limit);

    return query;
  }

  concurrentIPDByWard(db: Knex, date: any) {
    return db.raw(`
    SELECT
        '11320' AS hospcode,
        TO_CHAR(SYSDATE, 'YYYY-MM-DD') AS "date",
        ward.code AS wardcode,
        ward.name AS wardname,
        '114100' AS std_code,
        COUNT(DISTINCT CASE WHEN ipt.DCHDATE IS NULL THEN ipt.an END) AS cases,
        SUM(
            CASE 
                WHEN TRUNC(ipt.COME2WARDDATE) = TRUNC(SYSDATE)
                     AND ipt.DCHDATE IS NULL
                THEN 1 ELSE 0
            END
        ) AS new_case,
        SUM(
            CASE 
                WHEN TRUNC(ipt.DCHDATE) = TRUNC(SYSDATE)
                THEN 1 ELSE 0
            END
        ) AS discharge,
        SUM(
            CASE 
                WHEN TRUNC(pt.DDEATH) = TRUNC(SYSDATE)
                THEN 1 ELSE 0
            END
        ) AS death,
        CASE
    WHEN ward.code = '1' THEN 36
    WHEN ward.code = '10' THEN 15
    WHEN ward.code = '11' THEN 13
    WHEN ward.code = '12' THEN 35
    WHEN ward.code = '2' THEN 50
    WHEN ward.code = '3' THEN 5
    WHEN ward.code = '4' THEN 10
    WHEN ward.code = '6' THEN 10
    WHEN ward.code = '7' THEN 10
    WHEN ward.code = '8' THEN 20
    WHEN ward.code = '9' THEN 25
    WHEN ward.code = 'A6' THEN 60
    WHEN ward.code = 'A7' THEN 24
    WHEN ward.code = 'A8' THEN 24
    WHEN ward.code = 'CMT' THEN 5
    WHEN ward.code = 'M5' THEN 60
    WHEN ward.code = 'W5' THEN 50
    WHEN ward.code = 'VIP10' THEN 20
    END AS bed_normal,
        SUM(CASE WHEN room.ID_ROOM$TYPE = 3 AND ipt.DCHDATE IS NULL THEN 1 ELSE 0 END) AS bed_special,
        SUM(CASE WHEN room.id IN (1348,1349) AND room.ID_ROOM$TYPE = 29 AND ipt.DCHDATE IS NULL THEN 1 ELSE 0 END) AS bed_icu,
        0 AS bed_semi,
        SUM(CASE WHEN ward.id = 1822 AND room.ID_ROOM$TYPE = 18 AND ipt.DCHDATE IS NULL THEN 1 ELSE 0 END) AS bed_stroke,
        0 AS bed_burn,
        0 AS bed_minithanyaruk,
        0 AS bed_extra,
        SUM(CASE WHEN ward.id = 1042 AND room.ID_ROOM$TYPE = 18 AND ipt.DCHDATE IS NULL THEN 1 ELSE 0 END) AS lr,
        SUM(CASE WHEN room.ID_ROOM$TYPE = 32 AND ipt.DCHDATE IS NULL THEN 1 ELSE 0 END) AS clip,
        0 AS imc,
        0 AS homeward
    FROM room
    LEFT JOIN ward ON room.ID_WARD$ = ward.ID
    LEFT JOIN bed ON bed.ID_ROOM$ = room.ID
    LEFT JOIN ipt ON ipt.an = bed.an
    LEFT JOIN diag$visit ON ipt.id_diag$visit = diag$visit.id
    LEFT JOIN pt ON pt.id = diag$visit.id_pt
    WHERE ward.name NOT LIKE '%(ไม่ใช้)%'
      AND ward.name NOT LIKE '%Cohort%'
      AND ward.name NOT LIKE '%Coward%'
      AND ward.name NOT LIKE '%ยกเลิก%'
      AND ward.name NOT LIKE '%สนาม%'
      AND ward.UNUSED = 'N'
    GROUP BY ward.code, ward.name
    ORDER BY ward.code
  `);
  }
  concurrentIPDByClinic(db: Knex, date: any) {
    return [];
  }
  
  sumOpdVisitByClinic(db: Knex, date: any) {
    return [];
  }


  async getVisitForMophAlert(
    db: Knex,
    date: string,
    isRowCount: boolean = false,
    start: number = -1,
    limit: number = 1000
  ) {


    if (isRowCount) {
      const sqlCount = `
        SELECT COUNT(DISTINCT id) AS row_count
        FROM visit
        WHERE VSTDATE >= TRUNC(SYSDATE)
        AND VSTDATE < TRUNC(SYSDATE) + 1
        `;
      const rs = await db.raw(sqlCount);
      return rs;
    }
    let sql = `
        SELECT *
FROM (
SELECT DISTINCT
        :hospcode AS "hospcode",
        PT.CID AS "cid",
        PT.HN AS "hn",
        DIAG$VISIT.ID AS "vn",

        CASE
          WHEN department.name LIKE '%หอ%' THEN 'IPD'
          WHEN department.name LIKE '%คลิ%' OR 
               department.name LIKE '%นอก%' OR 
               department.name LIKE '%รังสีวิทยา%' OR 
               department.name LIKE '%หัวใจ%' OR 
               department.name LIKE '%กรรม%' OR 
               department.name LIKE '%แผน%' OR 
               department.name LIKE '%ออร์โธปิดิกส์%' OR 
               department.name LIKE '%จิตเวช%' OR 
               department.name LIKE '%ไต%' OR 
               department.name LIKE '%SMC%' OR 
               department.name LIKE '%เวชศาสตร์ฟื้นฟู%' OR 
               department.name LIKE '%โสต ศอ นาสิก%' OR 
               department.name LIKE '%กายภาพ%' OR 
               department.name LIKE '%คัดกรองทั่วไป%' 
          THEN 'OPD'
          WHEN department.name LIKE '%อุบัติเหตุ%' THEN 'ER'
          ELSE 'OTHER'
        END AS "department_type",

        NVL(NULLIF(department.code, ''), 28) AS "department_code",
        NVL(NULLIF(department.name, ''), 'แผนกไม่ระบุ') AS "department_name",
        TO_CHAR(DIAG$VISIT.VSTDATE,'YYYY-MM-DD') AS "date_service",
        TO_CHAR(DIAG$VISIT.VSTDATE,'HH24:mi:ss') AS "time_service",
ROWNUM rnum

      FROM pt
      LEFT JOIN DIAG$VISIT ON DIAG$VISIT.ID_PT = pt.ID
      LEFT JOIN DEPARTMENT ON DIAG$VISIT.ID_DEPARTMENT$ = DEPARTMENT.ID
      where
       VSTDATE >= TRUNC(SYSDATE)
        AND VSTDATE < TRUNC(SYSDATE) + 1
AND DIAG$VISIT.ID  is not NULL
AND PT.CID is NOT NULL
AND ROWNUM <= :start + :limit)
WHERE rnum >= :start

ORDER BY rnum
    `;
    console.log({ start, limit });
    // if (start >= 0 && limit > 0) {
    //   sql += ` OFFSET :start ROWS FETCH NEXT :limit ROWS ONLY`;
    // }

    const rs = await db.raw(sql, {
      hospcode: hisHospcode ?? '00000',
      start,
      limit
    });
    return rs;
  }

  // ### mode: count

  // const test = await db.raw("SELECT SYSDATE FROM dual");
  // console.log(test);


  // ### mode: data

  //  console.log(rs);

  //  return rs;
  // }uis

}


async getOpdVisit(db: Knex, visitNo: string | string[] | null = null, date: string | null = null, hospCode = hisHospcode) {
    const code = hospCode || '11320';
    const params: Record<string, any> = { hospcode: code };

    let whereSql = `WHERE 1=1`;

    if (visitNo) {
      if (Array.isArray(visitNo)) {
        if (visitNo.length === 0) return [];
        const binds = visitNo.map((_, idx) => `:vn_${idx}`);
        visitNo.forEach((v, idx) => {
          params[`vn_${idx}`] = v;
        });
        whereSql += ` AND dv.id IN (${binds.join(', ')})`;
      } else {
        params.vn = visitNo;
        whereSql += ` AND dv.id = :vn`;
      }
    } else if (date) {
      const targetDate = dayjs(date).format('YYYY-MM-DD');
      params.startDate = `${targetDate} 00:00:00`;
      params.endDate = `${targetDate} 23:59:59`;
      whereSql += ` AND dv.VSTDATE >= TO_DATE(:startDate, 'YYYY-MM-DD HH24:MI:SS')`;
      whereSql += ` AND dv.VSTDATE <= TO_DATE(:endDate, 'YYYY-MM-DD HH24:MI:SS')`;
    } else {
      // ป้องกันการดึงข้อมูลทั้งหมดในตารางกรณีไม่ส่งพารามิเตอร์
      whereSql += ` AND dv.VSTDATE >= TRUNC(SYSDATE) AND dv.VSTDATE < TRUNC(SYSDATE) + 1`;
    }

    const sql = `
      SELECT DISTINCT
        :hospcode || '-' || dv.id AS "visit_id",
        :hospcode AS "hospcode",
        TO_CHAR(dv.VSTDATE, 'DD/MM/YYYY') AS "visitDate",
        dv.id AS "vn",
        ACTIVITY$HEAD.id AS "PrescriptionNo",
        NVL(AE.ID_ACCIDENTLEVEL$, 5) AS "triage_level",
        CASE
          WHEN EXISTS (
            SELECT 1
            FROM oapp oa
            WHERE oa.id_diag$visit = dv.id
          ) THEN '2'
          WHEN activity$CODE.code IN ('252574', '60272', '264169') THEN '5'
          ELSE '1'
        END AS "service_type",
        '' AS "register_type",
        NVL(CLN.id, 0) AS "clinic_code",
        CASE
          WHEN CLN.NAME LIKE '%อุบัติ%' THEN 'er'
          WHEN CLN.NAME LIKE '%นอกเวลา%' THEN 'o'
          WHEN CLN.NAME LIKE '%SMC%' THEN 'S'
          WHEN CLN.NAME LIKE '%คลินิกไม่ระบุ%' THEN 'G'
          WHEN CLN.NAME LIKE '%คลินิก%' THEN 'G'
          ELSE 'N'
        END AS "clinic_type",
        TO_CHAR(oapp.OAPP_DATE, 'DD/MM/YYYY HH24:MI:SS') AS "time_appointment",
        TO_CHAR(dv.VSTDATE - (5/1440), 'DD/MM/YYYY HH24:MI:SS') AS "time_arrival",
        TO_CHAR(dv.VSTDATE, 'DD/MM/YYYY HH24:MI:SS') AS "time_regis",
        TO_CHAR(
          NVL(PRSC.MED$READY$DATE, dv.CLOSE$ACCOUNT$DATE),
          'DD/MM/YYYY HH24:MI:SS'
        ) AS "time_finished",
        DIAG$VISIT$NOTE.DIAGNOSIS AS "result_code",
        '' AS "detail",
        'HIS_MEDICAL2020' AS "data_source"
      FROM DIAG$VISIT dv
      LEFT JOIN oapp ON oapp.id_diag$visit = dv.id
      LEFT JOIN cln ON dv.id_cln$ = cln.id
      LEFT JOIN ACTIVITY$HEAD ON ACTIVITY$HEAD.id_diag$visit = dv.id
      LEFT JOIN ER$REFER$IN AI ON AI.ID_DIAG$VISIT = dv.ID
      LEFT JOIN EMS$VISIT AE ON AI.ID_EMS$VISIT = AE.ID
      LEFT JOIN activity$perform ON ACTIVITY$HEAD.ID = ACTIVITY$PERFORM.ID_ACTIVITY$HEAD
      LEFT JOIN activity$CODE ON activity$perform.ID_activity$code$ = activity$CODE.id
      LEFT JOIN PRSC ON ACTIVITY$HEAD.id = PRSC.ID_ACTIVITY$HEAD
      LEFT JOIN DIAG$VISIT$NOTE ON DIAG$VISIT$NOTE.ID_DIAG$VISIT = dv.ID
      ${whereSql}
    `;

    const result = await db.raw(sql, params);
    return Array.isArray(result) ? result : (result?.rows || []);
  }
}
