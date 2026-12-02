// 우주항공청 월력요항과 2026년 노동절·제헌절 추가 지정 반영.
const publicHolidays = new Map(Object.entries({
  '2026-01-01': '신정',
  '2026-02-16': '설 연휴', '2026-02-17': '설날', '2026-02-18': '설 연휴',
  '2026-03-01': '삼일절', '2026-03-02': '삼일절 대체공휴일',
  '2026-05-01': '노동절', '2026-05-05': '어린이날',
  '2026-05-24': '부처님오신날', '2026-05-25': '부처님오신날 대체공휴일',
  '2026-06-03': '전국동시지방선거', '2026-06-06': '현충일', '2026-07-17': '제헌절',
  '2026-08-15': '광복절', '2026-08-17': '광복절 대체공휴일',
  '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴',
  '2026-10-03': '개천절', '2026-10-05': '개천절 대체공휴일',
  '2026-10-09': '한글날', '2026-12-25': '기독탄신일',
  '2027-01-01': '신정',
  '2027-02-06': '설 연휴', '2027-02-07': '설날', '2027-02-08': '설 연휴',
  '2027-02-09': '설 대체공휴일', '2027-03-01': '삼일절',
  '2027-05-01': '노동절', '2027-05-03': '노동절 대체공휴일',
  '2027-05-05': '어린이날', '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-07-17': '제헌절', '2027-07-19': '제헌절 대체공휴일',
  '2027-08-15': '광복절', '2027-08-16': '광복절 대체공휴일',
  '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
  '2027-10-03': '개천절', '2027-10-04': '개천절 대체공휴일',
  '2027-10-09': '한글날', '2027-10-11': '한글날 대체공휴일',
  '2027-12-25': '기독탄신일', '2027-12-27': '기독탄신일 대체공휴일',
  // 한국천문연구원 2028년 사전 달력자료. 공식 발표 전 참고용.
  '2028-01-01': '신정',
  '2028-01-26': '설 연휴', '2028-01-27': '설날', '2028-01-28': '설 연휴',
  '2028-03-01': '삼일절', '2028-04-12': '국회의원선거일',
  '2028-05-01': '노동절', '2028-05-02': '부처님오신날', '2028-05-05': '어린이날',
  '2028-06-06': '현충일', '2028-07-17': '제헌절', '2028-08-15': '광복절',
  '2028-10-02': '추석 연휴', '2028-10-03': '추석·개천절', '2028-10-04': '추석 연휴',
  '2028-10-05': '대체공휴일', '2028-10-09': '한글날', '2028-12-25': '기독탄신일'
}));

const calculatedHolidays=new Map();
const dayMilliseconds=86400000;
const isoDay=timestamp=>new Date(timestamp).toISOString().slice(0,10);
function publicHoliday(date){
 const year=Number(date.slice(0,4));
 if(year<=2028)return publicHolidays.get(date);
 if(!calculatedHolidays.has(year))calculatedHolidays.set(year,forecastHolidays(year));
 return calculatedHolidays.get(year).get(date);
}
function forecastHolidays(year){
 const fixed=[
  ['01-01','신정',''],['03-01','삼일절','weekend'],['05-01','노동절','weekend'],
  ['05-05','어린이날','weekend'],['06-06','현충일',''],['07-17','제헌절','weekend'],
  ['08-15','광복절','weekend'],['10-03','개천절','weekend'],['10-09','한글날','weekend'],
  ['12-25','기독탄신일','weekend']
 ];
 const groups=fixed.map(([day,label,rule])=>({dates:[Date.parse(year+'-'+day)],label,rule}));
 const lunar=new Intl.DateTimeFormat('en-u-ca-dangi',{month:'numeric',day:'numeric',timeZone:'UTC'});
 const start=Date.UTC(year,0,1),end=Date.UTC(year+1,0,1);
 if(lunar.resolvedOptions().calendar==='dangi'){
  for(let day=start;day<end;day+=dayMilliseconds){
   const parts=lunar.formatToParts(day);
   const month=parts.find(part=>part.type==='month')?.value;
   const date=parts.find(part=>part.type==='day')?.value;
   if(month==='1'&&date==='1')groups.push({dates:[day-dayMilliseconds,day,day+dayMilliseconds],label:'설날',rule:'sunday'});
   if(month==='4'&&date==='8')groups.push({dates:[day],label:'부처님오신날',rule:'weekend'});
   if(month==='8'&&date==='15')groups.push({dates:[day-dayMilliseconds,day,day+dayMilliseconds],label:'추석',rule:'sunday'});
  }
 }
 const byDay=new Map();
 for(const {dates,label} of groups){
  for(const day of dates){
   const labels=byDay.get(day)??[];
   labels.push(label);
   byDay.set(day,labels);
  }
 }
 const substituteStarts=new Set();
 for(const {dates,rule} of groups){
  if(!rule)continue;
  if(dates.some(day=>{
   const weekday=new Date(day).getUTCDay();
   return weekday===0||(rule==='weekend'&&weekday===6)||byDay.get(day).length>1;
  }))substituteStarts.add(dates.at(-1));
 }
 for(const last of [...substituteStarts].sort((a,b)=>a-b)){
  let day=last+dayMilliseconds;
  while(byDay.has(day)||[0,6].includes(new Date(day).getUTCDay()))day+=dayMilliseconds;
  byDay.set(day,['예상 대체공휴일']);
 }
 return new Map([...byDay].filter(([day])=>day>=start&&day<end).map(([day,labels])=>[isoDay(day),labels.join('·')]));
}
