/* Tests the fund-mail parser (relay/FundMail.gs) on made-up emails laid out like the real ones.
   Every name, folio and figure here is invented. Run: node tools/mail_test.js */
const fs=require('fs'), path=require('path'), assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'..','relay','FundMail.gs'),'utf8');
const a=src.indexOf('/* ==== mail parser'), b=src.indexOf('/* ==== end mail parser');
if(a<0||b<0) throw new Error('mail parser block not found');
const {parse,date,signed}=new Function(src.slice(a,b)+'\nreturn {parse:parseFundMail_,date:mailDate_,signed:mailSigned_};')();
const KF='Some Fund <x@kfintech.com>', CA='"Some Fund" <enq_x@camsonline.com>';
const T=(name,from,subj,body,want)=>{
  const r=parse(from,subj,body);
  try{ assert.deepStrictEqual(r,want); }catch(e){ console.error('FAIL '+name+'\n got  '+JSON.stringify(r)+'\n want '+JSON.stringify(want)); process.exitCode=1; }
};
const F=f=>({fact:f});
T('nippon sip',KF,'Your Systematic Investment Plan (SIP) Transaction request is processed - Nippon India Mutual Fund',
 '<p>Dear A B,</p><table><tr><td>Transaction date</td><td>05/10/2026</td></tr><tr><td>Scheme – Plan Details</td><td>NIPPON INDIA X &amp; Y FUND - GROWTH PLAN</td></tr><tr><td>SIP Amount (₹)</td><td>1,000.00</td></tr><tr><td>NAV Date</td><td>06/10/2026</td></tr><tr><td>NAV (₹ per unit)</td><td>10.0000</td></tr><tr><td>Units (Nos.) allotted</td><td>99.995</td></tr></table>',
 F({t:'nippon-sip',d:'b',s:'NIPPON INDIA X & Y FUND - GROWTH PLAN',date:'2026-10-06',amt:1000,nav:10,u:99.995,sys:1,huf:0}));
T('nippon buy',KF,'Thank you for investing with us! Your Additional Purchase transaction is processed',
 'Dear A B, Greetings Scheme Details NIPPON INDIA Z FUND - GROWTH PLAN NAV Date 12/06/2026 Amount (Rs.) 2,00,000.00 NAV (Rs. per unit) 20.0000 Units (Nos.) Allotted 9999.500 To help',
 F({t:'nippon-buy',d:'b',s:'NIPPON INDIA Z FUND - GROWTH PLAN',date:'2026-06-12',amt:200000,nav:20,u:9999.5,huf:0}));
T('nippon sell with load',KF,'Your Nippon India Mutual Fund request for Redemption of units is processed',
 'Dear A B, We confirm your Redemption transaction in NIPPON INDIA Z FUND - GROWTH PLAN under Folio number 1 has been processed. NAV date 06/08/2026 NAV (Rs. per unit) 25.0000 Redemption Units (Nos.) 400.000 Exit Load (Rs.) 100.00 Redemption Amount (Rs.) 9,900.00 We',
 F({t:'nippon-sell',d:'s',s:'NIPPON INDIA Z FUND - GROWTH PLAN',date:'2026-08-06',amt:9900,nav:25,u:400,load:100,huf:0}));
T('canara, wide layout',KF,'SIP Transaction Confirmation: Folio – XXX1 :Canara Robeco Q Fund - Regular Growth',
 'Dear A B, The details are as follows: Canara Robeco Q Fund - Regular Growth Folio number Start date End date Frequency SIP allotment date Amount (Rs.) NAV Units Direct / ARN details XXX1 05/04/2026 04/12/2049 Monthly 5 October, 2026 999.95 50.0000 19.999 ARN-1 Please',
 F({t:'canara-sip',d:'b',s:'Canara Robeco Q Fund - Regular Growth',date:'2026-10-05',nav:50,u:19.999,amt:1000,sys:1,huf:0}));
T('canara, short layout',KF,'SIP Transaction Confirmation: Folio – XXX1 :Canara Robeco Q Fund - Regular Growth',
 'Dear A B, The details are as follows: Canara Robeco Q Fund - Regular Growth ₹999.95 Folio number SIP allotment date Units NAV XXX1 6 July, 2026 19.999 50.0000 Please',
 F({t:'canara-sip',d:'b',s:'Canara Robeco Q Fund - Regular Growth',date:'2026-07-06',nav:50,u:19.999,amt:1000,sys:1,huf:0}));
T('abakkus',KF,'Your SIP Transaction in Folio No.123 is processed',
 'Dear A B, Request Date 01/12/2026 Start date 01/10/2026 End date 31/12/2049 Amount (Rs.) 1000.00 Scheme details Abakkus Q Fund - Regular Growth Frequency Monthly Debit date 01/12/2026 Bank',
 F({t:'abakkus-sip',d:'b',s:'Abakkus Q Fund - Regular Growth',date:'2026-12-01',amt:1000,sys:1,soft:1,huf:0}));
T('icici sip',CA,'Folio 1 - Processing of systematic Purchase in ICICI Prudential Mutual Fund',
 'Dear A B, Folio No 1 Scheme Name ICICI Prudential Q Fund Growth Amount(Rs.) 1,000.00 Stamp Duty(Rs.) 0.05 Net Amount (Rs.) 999.95 Value Date 05-Nov-2026 Net Asset Value (Rs.) 10.00 Units 99.995 Please',
 F({t:'icici-buy',d:'b',s:'ICICI Prudential Q Fund Growth',date:'2026-11-05',amt:1000,nav:10,u:99.995,sys:1,huf:0}));
T('icici huf redemption with load',CA,'Folio 1 - Processing of Redemption in ICICI Prudential Mutual Fund',
 'Dear A B (HUF), Scheme Name ICICI Prudential Q Fund - Growth Exit Load(Rs.) 50.00 STT(Rs.) 0 TDS(Rs.) 0.00 Net Amount(Rs.) 4,950.00 Units 500.000 NAV (Rs.) 10.0000 Value Date 28-Sep-2026 Bank',
 F({t:'icici-sell',d:'s',s:'ICICI Prudential Q Fund - Growth',date:'2026-09-28',amt:4950,nav:10,u:500,load:50,huf:1}));
T('ppfas',CA,'Folio 1 - Processing of Purchase in Parag Parikh Flexi Cap Fund - Direct Plan Growth',
 "Dear Investor, Thank you for choosing to invest in Parag Parikh Flexi Cap Fund - Direct Plan Growth. The allotment details for your 'Purchase' transaction are: Amount 1,000.00 Value Date 10-Dec-2026 Folio No 1 Units allotted 9.999 Net Asset Value 100.0000 Please",
 F({t:'ppfas-buy',d:'b',s:'Parag Parikh Flexi Cap Fund - Direct Plan Growth',date:'2026-12-10',amt:1000,nav:100,u:9.999}));
T('helios sip',CA,'Posting Confirmation','Dear A B, Thank you for your investment in Helios Mutual fund! Your systematic request in Helios Q Fund - Regular Growth; for Rs.1,000.00 has been processed at the NAV of 02-Nov-2026. In case',
 F({t:'helios',d:'b',s:'Helios Q Fund - Regular Growth',date:'2026-11-02',amt:1000,sys:1,huf:0}));
T('helios lumpsum',CA,'Posting Confirmation','Dear A B, Thank you for your investment in Helios Mutual fund! Your request in Helios Q Fund - Regular Growth; for Rs.50,000.00 has been processed at the NAV of 17-Apr-2026.',
 F({t:'helios',d:'b',s:'Helios Q Fund - Regular Growth',date:'2026-04-17',amt:50000,huf:0}));
/* the same subject could carry a redemption one day; a wrong direction must never be guessed */
T('helios redemption is not a purchase',CA,'Posting Confirmation','Dear A B, Your redemption request in Helios Q Fund - Regular Growth; for Rs.50,000.00 has been processed at the NAV of 17-Apr-2026.',{look:1});
T('sbi redemption',CA,'Folio 1 - Processing of Redemption in SBI Mutual Fund','Dear Investor, Your redemption in SBI Q Fund - Regular Growth has been processed with a value date of 15-Dec-2026. The',
 F({t:'sbi-sell',d:'s',s:'SBI Q Fund - Regular Growth',date:'2026-12-15'}));
T('sbi paid',CA,'Redemption  - Posting Processing Confirmation Electronic/Cheque','Dear Investor, The pay-out details are Scheme Name :SBI Q Fund Reg Gr Trade Date :15-OCT-2026 Amount :1000 Payout Date :19-OCT-2026',
 F({t:'sbi-paid',d:'s',s:'SBI Q Fund Reg Gr',date:'2026-10-15',amt:1000}));
T('axis swp',KF,'SWP Redemption Request Processed & Payout Details','Dear A B, redemption from your investment in Axis Q Fund of Fund Regular Growth has been successfully processed. Folio Number : X Amount (Rs.) : 1000.00 SWP date : 05/05/2026 Reg.',
 F({t:'axis-swp',d:'s',s:'Axis Q Fund of Fund Regular Growth',date:'2026-05-05',amt:1000,sys:1,huf:0}));
/* known kind, changed layout -> asks the owner to look, never guesses */
T('layout changed',CA,'Folio 1 - Processing of Redemption in SBI Mutual Fund','Dear Investor, all new words',{look:1});
T('unknown transaction email',KF,'Additional Purchase Confirmation','Please find attached',{look:1});
for(const s of ['Acknowledgement Receipt (OTP)','Authorisation link for SWP Transaction in X','SIP Termination details- X','Statement of Account for Folio No. 1','Payout-Intimation for Redemption Transaction For Folio No. 1','Distributor Initiated SWP Transaction – Confirmed','Your Systematic Investment Plan request received in Folio No.','Monthly portfolio disclosure for all schemes','Redemption Transaction Approval','Redemption transaction acknowledgement','Alert-X-Processing of SIP Cancellation','Your redemption payout has been credited'])
  T('ignored: '+s,KF,s,'',null);
T('not a registrar','Fake <x@kfintech.com.evil.com>','Additional Purchase Confirmation','',null);
T('display name is not the sender','"x@camsonline.com" <a@b.com>','Posting Confirmation','',null);
T('an address inside the display name','"x <x@camsonline.com>" <a@evil.com>','Posting Confirmation','',null);
T('a customer without a name',KF,'Your SIP Transaction in Folio No.123 is processed','Dear Customer, Amount (Rs.) 1000.00 Scheme details Abakkus Q Fund - Regular Growth Frequency Monthly Debit date 01/12/2026 Bank',
 F({t:'abakkus-sip',d:'b',s:'Abakkus Q Fund - Regular Growth',date:'2026-12-01',amt:1000,sys:1,soft:1}));
T('a failed instalment',CA,'Your SIP instalment has been rejected','',{look:1,bad:1});
const G='mx.google.com; ';
for(const [ok,...h] of [[true,G+'dkim=pass header.i=@camsonline.com header.s=a header.b=x; spf=pass (google.com: ok) smtp.mailfrom=y@camsonline.com; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=camsonline.com'],
  [true,G+'dkim=pass header.i=@mail.kfintech.com header.s=a'],[false,G+'dkim=pass header.i=@evil.com; dmarc=fail header.from=camsonline.com'],
  [false,G+'dkim=pass header.i=@camsonline.com.evil.com'],[false,G+'dkim=pass header.i=@evilcamsonline.com'],[false,G+'dmarc=fail (header.from=camsonline.com); dkim=neutral'],
  [false,G+'dkim=fail header.i=@evil.com','evil.net; dkim=pass header.i=@camsonline.com'],[false,'evil.net; dkim=pass header.i=@camsonline.com'],[false]])
  assert.strictEqual(signed(h),ok,h.join('|'));
assert.strictEqual(date('31/02x'),null); assert.strictEqual(date('15-OCT-2026'),'2026-10-15');
if(!process.exitCode) console.log('fund mail parser: all checks passed');
