// Programul de Revelion 29.12.2026 – 03.01.2027, primit pe grup. Se rulează o dată:
//   docker exec -i gasca-istanbul node - < /opt/gasca-istanbul/ops/revelion-2026.js
// Rulat din nou, nu dublează nimic: rescrie aceleași înregistrări.
const U = 'http://127.0.0.1:3000/api/items';
const H = { 'Content-Type': 'application/json', 'X-Group-Code': process.env.GROUP_CODE || '', 'X-Admin-Code': process.env.ADMIN_CODE || '' };
const ZIUA = 540, PRANZ = 780, APOI = 900, SEARA = 1170;   // ordinea în zi, în minute
const plan = [
  ['rv01', '2026-12-29', '05:00', null, 'Plecare', 'Punct de întâlnire: OMV Șos. Giurgiului, la 05:30. Luați sandvișuri, apă, cafea, suc: în Bulgaria nu sunt magazine pe drum. Buget total estimat: 280 € + 2.200 lei de persoană (cam 700 €), fără carburant și taxe de drum.'],
  ['rv02', '2026-12-29', 'Seara', SEARA, 'Cină la Beyti (Florya)', 'Buget estimat 400 lei/pers. În funcție de oră: acvariu sau alte activități în zonă.'],
  ['rv03', '2026-12-30', 'Ziua', ZIUA, 'Hagia Sophia, Moscheea Albastră, Palatul Topkapı, Cisterna', 'Buget estimat 150 €/pers.'],
  ['rv04', '2026-12-30', 'Prânz', PRANZ, 'Restaurant Konyalı', 'Buget estimat 300 lei/pers.'],
  ['rv05', '2026-12-30', 'Seara', SEARA, 'Cină în zona în care suntem', 'Buget estimat 200 lei/pers.'],
  ['rv06', '2026-12-31', 'Ziua', ZIUA, 'Plimbare prin Nișantași, prânz în zonă', 'Buget estimat 200 lei/pers.'],
  ['rv07', '2026-12-31', 'Seara', SEARA, 'Revelion la hotel', 'Buget 80 €/adult, plus băutură 50 €/adult.'],
  ['rv08', '2027-01-01', 'Prânz', PRANZ, 'Lacivert (prânz târziu)', 'Buget estimat 400 lei/pers.'],
  ['rv09', '2027-01-01', 'Apoi', APOI, 'Plimbare prin Bebek și Ortaköy, apoi la hotel', ''],
  ['rv10', '2027-01-02', 'Ziua', ZIUA, 'Shopping: Marele Bazar sau Florentia Village (outlet)', 'Tersane Istanbul. Prânz în zonă, buget estimat 200 lei/pers.'],
  ['rv11', '2027-01-02', 'Seara', SEARA, 'Cină la Mykorini', 'Buget estimat 400 lei/pers.'],
  ['rv12', '2027-01-03', 'Ziua', ZIUA, 'Plecarea spre casă', '']
];
const places = [
  ['rvp1', 'Beyti (Florya)', 'Mâncare', 'Cină 29.12'],
  ['rvp2', 'Istanbul Aquarium Florya', 'De văzut', 'Lângă Beyti, dacă e timp pe 29.12'],
  ['rvp3', 'Cisterna Bazilica', 'De văzut', '30.12, cu Hagia Sophia și Topkapı'],
  ['rvp4', 'Konyalı Topkapı', 'Mâncare', 'Prânz 30.12'],
  ['rvp5', 'Nișantași', 'Cumpărături', 'Plimbare 31.12'],
  ['rvp6', 'Lacivert Restaurant', 'Mâncare', 'Prânz târziu 01.01'],
  ['rvp7', 'Bebek', 'De văzut', 'Plimbare 01.01'],
  ['rvp8', 'Ortaköy', 'De văzut', 'Plimbare 01.01'],
  ['rvp9', 'Florentia Village Istanbul', 'Cumpărături', 'Outlet, varianta de shopping din 02.01'],
  ['rvp10', 'Tersane Istanbul', 'Cumpărături', '02.01'],
  ['rvp11', 'Mykorini', 'Mâncare', 'Cină 02.01']
];
const put = (c, id, data) => fetch(U + '/' + c + '/' + id, { method: 'PUT', headers: H, body: JSON.stringify({ data }) });
(async () => {
  let ok = 0, bad = [];
  for (const [id, date, time, ord, title, note] of plan) { const r = await put('plan', id, ord == null ? { date, time, title, note } : { date, time, ord, title, note }); r.ok ? ok++ : bad.push(id + ' ' + r.status); }
  for (const [id, name, cat, note] of places) { const r = await put('places', id, { name, cat, note }); r.ok ? ok++ : bad.push(id + ' ' + r.status); }
  // datele excursiei și cursul: 1 leu = 10 lire
  const s = (await (await fetch(U, { headers: H })).json()).find(x => x.col === 'trip' && x.id === 'settings');
  if (s) {
    const d = { ...s.data, start: '2026-12-29', end: '2027-01-03', rates: { ...(s.data.rates || {}), TRY: 0.1 } };
    const r = await put('trip', 'settings', d); r.ok ? ok++ : bad.push('setări ' + r.status + (r.status === 403 ? ' (lipsește ADMIN_CODE)' : ''));
  }
  console.log('Gata: ' + plan.length + ' momente în program, ' + places.length + ' locuri, datele 29.12–03.01 și cursul 1 leu = 10 lire.' + (bad.length ? ' Probleme: ' + bad.join(', ') : ''));
})();
