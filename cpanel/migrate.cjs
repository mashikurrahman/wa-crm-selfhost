// Applies Supabase migrations in filename order, one transaction each, and records them
// in supabase_migrations.schema_migrations like the Supabase CLI does. Stops on first error.
const fs=require('fs'),path=require('path'),{Client}=require('pg');
const [envFile,dir]=process.argv.slice(2);
const url=fs.readFileSync(envFile,'utf8').split(/\r?\n/).find(l=>l.startsWith('SUPABASE_DB_URL='))?.slice(16).trim();
if(!url||url.includes('YOUR-')) throw new Error('SUPABASE_DB_URL not filled');
(async()=>{
 const c=new Client({connectionString:url,ssl:{rejectUnauthorized:false}});
 await c.connect().catch(e=>{console.error('CONNECT FAILED:',e.message.replace(url,'<url>'));process.exit(1)});
 await c.query(`create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations(version text primary key, statements text[], name text)`);
 const done=new Set((await c.query('select version from supabase_migrations.schema_migrations')).rows.map(r=>r.version));
 const files=fs.readdirSync(dir).filter(f=>/^\d+_.+\.sql$/.test(f)).sort();
 let n=0;
 for(const f of files){
  const [,ver,name]=f.match(/^(\d+)_(.+)\.sql$/);
  if(done.has(ver)){continue}
  const sql=fs.readFileSync(path.join(dir,f),'utf8');
  try{
   await c.query('begin');await c.query(sql);
   await c.query('insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3)',[ver,name,[sql]]);
   await c.query('commit');n++;
  }catch(e){await c.query('rollback').catch(()=>{});console.error(`FAILED at ${f}: ${e.message}${e.position?' (char '+e.position+')':''}`);console.error(`applied ${n} this run, ${done.size} before`);process.exit(2)}
 }
 console.log(`OK: applied ${n} this run, ${done.size} already there, ${files.length} files total`);
 await c.end();
})();
