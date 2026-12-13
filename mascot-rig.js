import { group, sides, oval, hoop, lifeRing, cord, eyes, blossom, maple, star, paws, smile } from './mascot-wardrobe.js';
import { actionDuration } from './mascot-catalog.js';

const {sin,cos,PI}=Math;
const ivory='#fff5de';
const gold='#ffb635';
const ink='#201627';

function rabbit(body){
  const coat='#ffecdf';
  const head=group(body,0,.054,.05);
  oval(body,'#ffdbd1',0,-.54,-.02,.401,.411,.344,'soft',.94,.12);
  oval(body,coat,.382,-.642,-.131,.168);
  oval(body,ivory,0,-.58,.191,.285,.306,.157);
  const ears=[],arms=[];
  for(const s of sides){
    const ear=group(head,s*.242,.33,-.105);
    oval(ear,coat,0,.275,0,.156,.341,.143,'soft',.9,-.15);
    oval(ear,'#ff8a9b',0,.302,.097,.097,.25,.05,'soft',.9,-.15);
    ears.push(ear);
    const arm=group(body,s*.322,-.411,.111);
    oval(arm,coat,0,-.122,.056,.114,.202,.118,'soft',1,-.11);
    arms.push(arm);
  }
  oval(head,coat,0,0,0,.617,.498,.504,'soft',.9,.076);
  const lashes=eyes(head,.241,-.035,.466,.081,-.157,.417);
  smile(head,-.135,.494);
  const crown=group(head,.377,.35,.23);
  crown.rotation.set(-.4,.48,-.22);
  oval(crown,'#247957',.137,.118,-.028,.068,.162,.056,'soft',1,.59).rotation.z=-.78;
  blossom(crown,0,0,.01,1.05);
  blossom(crown,.165,-.122,.026,.63);
  blossom(crown,-.157,.097,-.035,.6);
  // Grosgrain ribbon at the neck.
  for(const s of sides){
    oval(body,'#d82e64',s*.128,-.432,.36,.144,.088,.055,'satin',.77).rotation.z=s*.15;
    oval(body,'#eb4268',s*.071,-.552,.339,.052,.138,.023,'soft',.9).rotation.z=s*.36;
  }
  oval(body,gold,0,-.444,.412,.077,.077,.045,'metal');
  const feet=paws(body,coat,.211,-.838,.18,.162);
  const petals=Array.from({length:5},()=>{
    return oval(body,'#ff88b6',0,0,0,.048,.079,.027,'satin',.94,.26);
  });
  return {head,lashes,turn:-.12,move(p){
    const {t,act,phase}=p;
    const jump=act*Math.abs(sin(phase*PI*3));
    const squash=(1-Math.abs(sin(phase*PI*3)))*act;
    body.position.y+=jump*.119;
    body.scale.y*=1-.105*squash;
    body.rotation.y+=act*.31*sin(phase*PI*2);
    for(let i=0;i<2;i++){
      const s=sides[i];
      ears[i].rotation.z=-s*(.23+.13*sin(t*3.4+i)+squash*.26)+.16*act*sin(phase*PI*6);
      ears[i].rotation.x=.24*sin(t*2.2+i)+jump*.18;
      arms[i].rotation.z=s*(.36+.11*sin(t*2.8)+jump*1.16);
      arms[i].rotation.x=-.16-jump*.56;
      feet[i].rotation.x=-jump*.4;
    }
    petals.forEach((petal,i)=>{
      const a=t*1.05+2*PI*i/5;
      petal.position.set((i%2?1:-1)*(.705+.108*sin(a)),.55*sin(a*.85+i),.18*cos(a));
      petal.rotation.set(a,a*2,a*1.8);
      petal.scale.setScalar(.8+act*.65);
      petal.scale.multiply({x:.048,y:.079,z:.027});
    });
  }};
}

function penguin(body){
  const navy='#123554';
  const head=group(body,0,.199,0);
  oval(body,navy,0,-.4,0,.485,.546,.42);
  oval(body,'#fffae4',0,-.445,.2,.387,.415,.26);
  oval(head,navy,0,0,0,.614,.614,.512,'soft',.94,.085);
  oval(head,'#fff6e8',0,-.171,.255,.54,.402,.294,'soft',.89);
  const flippers=[];
  for(const s of sides){
    oval(head,'#fff6e8',s*.21,-.082,.294,.284,.316,.245,'soft',1,.062);
    const fin=group(body,s*.38,-.224,.1);
    oval(fin,navy,0,-.282,0,.134,.369,.134,'satin',.95,.32);
    flippers.push(fin);
  }
  const lashes=eyes(head,.246,-.063,.529,.078,-.179,.507,ink);
  oval(head,'#ff8815',0,-.21,.545,.167,.083,.167,'satin',.8);
  oval(head,'#ffae24',0,-.176,.558,.174,.065,.173,'satin',.98);
  // Diving goggles and breathing tube, resting above the eyes.
  const goggles=group(head,0,.309,.407);
  goggles.rotation.x=-.47;
  for(const s of sides){
    const lens=group(goggles,s*.224,0,0);
    lens.rotation.y=s*.3;
    oval(lens,'#ff9824',0,.003,-.025,.236,.184,.08,'satin',.74);
    oval(lens,'#015565',0,0,.008,.2,.152,.079,'satin',.78);
    oval(lens,'#20d2d9',0,0,.045,.177,.13,.063,'glass',.8);
    oval(lens,'#efffff',-.065,.042,.103,.024,.054,.012,'light').rotation.z=-.6;
    oval(head,'#ff9811',s*.499,.191,.066,.108,.087,.31,'satin',.78);
  }
  oval(goggles,'#fa5f13',0,0,0,.075,.047,.039);
  cord(head,'#1ebca8',[[.48,.02,.09],[.64,.11,.09],[.66,.44,.09],[.707,.618,.09]],.055,'satin');
  oval(head,'#ff8227',.7,.603,.09,.076,.116,.077,'satin',.59).rotation.z=-.31;
  const ring=lifeRing(body);
  const feet=paws(body,'#ff9019',.237,-.838,.119,.183);
  const bubbles=[...Array(4)].map((_,i)=>oval(body,'#28cce7',0,0,0,i%2?.076:.044,undefined,undefined,'glass'));
  return {head,lashes,turn:-.17,move({t,act,phase}){
    const stroke=phase*PI*5;
    body.rotation.x+=act*.58;
    head.rotation.x-=act*.47;
    body.rotation.z+=.09*sin(t*2.6)+act*.25*sin(stroke*.5);
    body.position.y+=.072*sin(t*3.2)+act*.09;
    ring.rotation.z=.023*cos(t*2.7);
    for(const i of [0,1]){
      flippers[i].rotation.set(-.6*act*sin(stroke+i*PI),0,sides[i]*(1.19+.21*sin(t*3)+act*.56*cos(stroke)));
      feet[i].rotation.x=.23*sin(t*3.1+i*PI)+act*.56*sin(stroke*2+i*PI);
    }
    bubbles.forEach((b,i)=>{
      const u=(t*.39+i*.24)%1;
      b.position.set((i%2?1:-1)*(.81+.08*sin(t*5+i)),u*1.54-.64,.114);
      b.visible=u>.05&&u<.95;
    });
  }};
}

function fox(body){
  const orange='#ff7722',cream='#fff2cd';
  const head=group(body,-.06,.076,.005);
  oval(body,orange,0,-.519,0,.393,.45,.347,'soft',1,.21);
  oval(body,cream,0,-.458,.24,.267,.312,.159,'soft',.96,-.38);
  const ears=[];
  for(const s of sides){
    const ear=group(head,s*.39,.29,-.109);
    oval(ear,'#ad350d',0,.232,0,.169,.305,.121,'soft',.88,.64);
    oval(ear,orange,0,.147,.013,.22,.31,.138,'soft',.87,.62);
    oval(ear,'#733321',0,.172,.086,.138,.215,.077,'soft',.88,.63);
    oval(ear,'#fff1b7',0,.105,.15,.099,.139,.047,'soft',.86,.69);
    ears.push(ear);
  }
  oval(head,orange,0,0,0,.627,.512,.482,'soft',.935,.16);
  for(const s of sides){
    oval(head,cream,s*.279,-.249,.246,.361,.19,.182,'soft',1,.21).rotation.z=s*.31;
    oval(head,cream,s*.568,-.14,.156,.079,.154,.073,'soft',1,.72).rotation.z=-s*1.05;
    oval(head,'#803523',s*.26,.124,.428,.067,.022,.021).rotation.z=s*.32;
    oval(body,'#d34e11',s*.314,-.569,.139,.104,.197,.121).rotation.z=s*.2;
    oval(body,'#78311b',s*.345,-.673,.179,.098,.108,.104);
  }
  const lashes=eyes(head,.277,-.039,.433,.074,-.161,.414);
  oval(head,cream,0,-.178,.425,.18,.123,.099);
  smile(head,-.176,.525);
  const ornament=maple(head,.34,.29,.34,1.06);
  ornament.rotation.set(-.39,.42,-.53);
  hoop(body,'#ae1d23',0,-.346,0,.372,.047,'satin',true);
  const bell=group(body,0,-.415,.426);
  oval(bell,gold,0,0,0,.101,.103,.091,'metal');
  oval(bell,'#662c13',0,-.029,.086,.023,.033,.011);
  paws(body,'#6d2c19',.182,-.869,.186,.133);
  // The base and tip pivot independently so the tail follows the bow.
  const tail=group(body,.188,-.72,-.29);
  oval(tail,orange,.295,.155,0,.248,.439,.231,'soft',1,-.34).rotation.z=-.83;
  const tip=group(tail,.49,.38,0);
  oval(tip,'#ff9131',.016,.062,.023,.231,.313,.231,'soft',1,.16);
  oval(tip,cream,.027,.28,0,.172,.32,.188,'soft',.98,.66).rotation.z=.31;
  return {head,lashes,turn:-.19,move({t,phase,act}){
    const bow=act*(.7-.3*cos(phase*PI*2));
    bell.position.set(0,-.415-bow*.149,.426-bow*.239);
    head.rotation.x+=bow*.637;
    head.position.y=.076-bow*.116;
    head.position.z=.005+bow*.243;
    tail.rotation.z=.16*sin(t*2.3)+act*.32*sin(phase*PI*7);
    tip.rotation.z=.17*cos(t*2.3)+act*.24*cos(phase*PI*7);
    ears.forEach((e,i)=>e.rotation.z=-sides[i]*(.29+.065*sin(t*3.2+i)+bow*.19));
    body.rotation.y+=.19*act*sin(phase*PI*2);
  }};
}

function bird(body){
  const head=group(body,0,-.095,0);
  const wool='#326cc9', snow='#fffdf3', plum='#352035';
  oval(head,snow,0,0,0,.687,.713,.595,'soft',.94,.093);
  const lashes=eyes(head,.247,.145,.551,.068,.034,.515,ink);
  oval(head,'#311e2d',0,.072,.593,.084,.05,.086,'satin',.93,-.28);
  const wings=[];
  for(const s of sides){
    const wing=group(head,s*.527,-.129,.01);
    oval(wing,plum,0,-.229,0,.155,.376,.196,'soft',.98,-.48);
    oval(wing,'#965238',s*.067,-.137,.073,.094,.244,.119,'soft',1,-.45);
    oval(wing,ivory,s*.037,-.163,.184,.029,.135,.034,'soft',.99,-.53);
    wings.push(wing);
    oval(body,plum,s*.139,-.774,.111,.107,.071,.143,'satin',.84).rotation.y=s*.22;
  }
  oval(body,plum,.385,-.528,-.52,.111,.542,.092,'soft',.89).rotation.z=1.22;
  const wrap=group(head,0,-.19,.006);
  wrap.rotation.z=.08;
  oval(wrap,wool,0,0,0,.714,.145,.625,'soft',.75);
  oval(wrap,'#729de2',0,.069,0,.712,.076,.622,'soft',.86);
  const scarf=group(wrap,.426,0,.42);
  oval(scarf,wool,0,-.234,0,.114,.285,.086,'soft',.58);
  oval(scarf,'#fffcdd',0,-.398,0,.116,.027,.086,'soft',.7);
  for(let i=-1;i<=1;i++) oval(scarf,wool,i*.069,-.536,0,.031,.055,.045);
  star(wrap,.379,0,.563,.135).rotation.y=.38;
  const cap=group(head,-.125,.516,-.039);
  oval(cap,wool,0,.095,0,.508,.354,.495,'soft',.93,.18);
  oval(cap,'#779fed',0,.045,0,.557,.122,.538,'soft',.78);
  for(let j=-8;j<=8;j++){
    const a=j*.173;
    oval(cap,'#95baff',.552*sin(a),.05,.534*cos(a),.022,.078,.019,'soft',.82).rotation.y=a;
  }
  const pom=group(cap,.045,.38,.083);
  oval(pom,snow,0,.075,0,.149);
  return {head,lashes,turn:-.14,move({t,phase,act}){
    const beat=sin(phase*PI*12);
    body.position.y+=.044*sin(3.76*t)+act*(.091-.04*beat);
    body.rotation.z+=act*.15*sin(phase*PI*4);
    for(const i of [0,1]) wings[i].rotation.z=sides[i]*(.47+.22*cos(t*4.4)+act*(1.04+.74*beat));
    scarf.rotation.z=.41+.139*sin(t*3.76)+act*(.52+.18*sin(phase*PI*8));
    cap.rotation.z=.228+.04*sin(t*3.76-.7);
    pom.rotation.z=.11*sin(t*3.76-.92)+act*.46*sin(phase*PI*8);
  }};
}

function jelly(body){
  const head=group(body,0,.21,0);
  const tendrils=[];
  for(let i=-2;i<=2;i++){
    const strand=group(head,i*.228,-.232,.04+.21*cos(i*1.3));
    const len=.84-Math.abs(i)*.121;
    const color=i%2===0?'#25bee2':'#9581ef';
    const points=Array.from({length:8},(_,j)=>{
      const a=i*.85+j*.82;
      return [.063*sin(a),-len*j/7,.09*cos(a)];
    });
    cord(strand,color,points,.054,'glass');
    oval(strand,'#65dde9',...points[7],.082,.093,.082,'glass');
    tendrils.push(strand);
  }
  const dome=oval(head,'#53bbe7',0,.136,0,.748,.56,.67,'glass',.87,.245);
  oval(head,'#6c67cc',0,-.194,0,.738,.16,.649,'glass',.82);
  const frill=group(head,0,-.222,0);
  for(let i=0;i<14;i++){
    const a=PI*i/7;
    oval(frill,i%2===0?'#77e8f3':'#8fd8fd',.61*sin(a),0,.54*cos(a),.176,.127,.144,'glass').rotation.y=a;
  }
  const lashes=eyes(head,.266,.045,.656,.084,-.053,.608,'#172854');
  cord(head,'#30305a',[[-.067,-.017,.683],[0,-.053,.687],[.067,-.017,.683]],.017);
  star(head,.471,.374,.382,.149,'#fff1ae').rotation.set(-.48,.59,.34);
  for(const [x,y,z,r] of [[-.29,.491,.458,.067],[-.408,.409,.445,.032],[-.185,.532,.45,.033]]){
    oval(head,'#f3ffff',x,y,z,r,r*1.22,r*.59,'light').rotation.z=-.9;
  }
  const sparks=Array.from({length:8},(_,i)=>oval(body,i%2?'#7cfaff':'#a185ff',0,0,0,.04,.04,.04,'glass'));
  return {head,lashes,turn:-.08,move({t,phase,act}){
    const a=t*2.58+act*sin(phase*PI*6);
    const pulse=sin(a);
    dome.userData.glow=act*(.53+.47*sin(phase*PI*6));
    body.position.y+=.105*pulse;
    body.rotation.z+=.091*sin(t*1.64);
    head.scale.set(1+.049*cos(a),1-.064*cos(a),1);
    frill.rotation.y=t*.41;
    tendrils.forEach((strand,i)=>{
      strand.rotation.set(.25*cos(a+i),.71*sin(a+i*.69),.175*sin(a+.62*i)+act*.12*(i-2));
    });
    sparks.forEach((s,i)=>{
      const u=(t*.32+i*.386)%1, theta=i*2.4+t*.34;
      const r=.76+.246*u;
      s.position.set(cos(theta)*r,sin(theta)*r,.17*sin(theta*3));
      s.scale.setScalar((.035+.078*act)*sin(PI*u));
    });
  }};
}

function cat(body){
  const shell='#312858', steel='#6662a6', led='#06f9f9', pink='#ff248f';
  const head=group(body,0,.128,.024), ears=[], lashes=[], feet=[];
  const tail=group(body,.143,-.701,-.12);
  cord(tail,steel,[[0,0,0],[.496,.011,0],[.648,.177,0],[.644,.439,0],[.755,.54,0]],.062,'metal');
  oval(tail,pink,.747,.561,0,.1,.094,.094,'light');
  oval(body,steel,0,-.526,0,.377,.371,.333,'metal',.79);
  oval(body,shell,0,-.565,.18,.317,.269,.221,'satin',.7);
  hoop(body,pink,0,-.371,0,.343,.039,'light',true);
  oval(body,led,0,-.514,.408,.069,.069,.034,'light',.51).rotation.z=.79;
  for(const s of sides){
    const ear=group(head,.422*s,.35,-.157);
    oval(ear,shell,0,.185,0,.226,.314,.152,'satin',.66,.644);
    oval(ear,led,0,.183,.061,.191,.278,.135,'light',.71,.677);
    oval(ear,pink,0,.19,.11,.138,.219,.112,'satin',.68,.667);
    ears.push(ear);
    const phone=group(head,.65*s,.024,.012);
    oval(phone,steel,0,0,0,.154,.27,.265,'metal',.69);
    oval(phone,pink,.068*s,0,0,.106,.245,.232,'light',.68);
    oval(phone,shell,.119*s,0,0,.091,.192,.191,'satin',.74);
    const leg=group(body,s*.205,-.617,.15);
    oval(leg,steel,0,-.115,0,.141,.208,.155,'metal',.72);
    oval(leg,led,0,-.18,0,.14,.064,.163,'light',.61);
    oval(leg,shell,0,-.253,.057,.171,.126,.211,'satin',.68);
    feet.push(leg);
  }
  oval(head,shell,0,0,0,.701,.509,.494,'satin',.73);
  oval(head,'#8c80cb',0,-.019,.212,.64,.422,.37,'metal',.78);
  oval(head,'#0d1030',0,-.026,.266,.586,.367,.367,'satin',.77);
  for(const s of sides){
    const eye=group(head,s*.246,.008,.621);
    eye.rotation.y=s*.24;
    oval(eye,'#157daa',0,0,0,.088,.146,.038,'satin',.64);
    oval(eye,led,0,0,.018,.066,.127,.031,'light',.71);
    lashes.push(eye);
    for(let i=0;i<2;i++){
      oval(head,pink,s*(.35+i*.068),-.132,.573-i*.029,.015,.044,.014,'light',.8).rotation.z=-.49;
    }
    cord(head,led,[[0,-.083,.642],[s*.062,-.125,.634],[s*.117,-.088,.636]],.013,'light');
  }
  const scan=group(head,0,0,.646);
  const beam=oval(scan,led,0,0,0,.506,.014,.012,'light',.68);
  return {head,lashes,turn:-.146,move({t,phase,act}){
    const turn=act*sin(phase*PI*3);
    head.rotation.y+=turn*.554;
    head.rotation.z+=.089*sin(t*2.09);
    tail.rotation.z=.149*sin(t*3.35)+.103*turn;
    tail.rotation.x=.515*sin(t*3.35+.6);
    scan.position.y=.274*sin(phase*PI*6);
    beam.visible=act>.24;
    beam.scale.x=.426*act;
    for(const i of [0,1]){
      ears[i].rotation.z=-sides[i]*(.29+.074*sin(t*2.6+i)+.186*turn);
      feet[i].rotation.x=-Math.max(0,sides[i]*sin(phase*PI*4))*.76*act;
    }
  }};
}

function questOwl(body){
  const head=group(body,0,.14,.012),wings=[],tufts=[];
  const green='#31725a',lightGreen='#70aa75';
  const gold='#efbd5b',ivory='#f4e8cd';
  // A rounded chestnut body, a pale feathered bib and soft little toes.
  oval(body,'#865c41',0,-.505,-.018,.433,.373,.359,'satin',.96,.1);
  oval(body,'#d8bb88',0,-.537,.238,.283,.277,.151,'soft',.92,.2);
  oval(body,'#ead6aa',0,-.451,.347,.146,.15,.033,'satin',.88);
  const feet=paws(body,'#d99d54',.198,-.811,.206,.167);
  feet.forEach(foot=>{
    for(let i=-1;i<=1;i++) oval(foot,'#f0bd68',i*.054,-.015,.094,.027,.048,.024,'satin');
  });
  // The short forest cape peeks out around both sides and ends in a scalloped gold hem.
  const cape=group(body,0,-.432,-.205);
  oval(cape,'#123e37',0,-.14,0,.397,.297,.103,'satin',.84,.35);
  oval(cape,'#1c5849',0,-.074,.059,.349,.214,.048,'soft',.89,.18);
  // Two emerald tails fall over the shoulders, with a stitched gold edge.
  const mantle=group(body,0,-.397,.12);
  for(const s of sides){
    const fold=oval(mantle,s<0?'#1d5548':'#235f4a',s*.272,-.136,.169,.178,.276,.096,'satin',.87,.24);
    fold.rotation.z=-s*.11;
    const stripe=oval(mantle,lightGreen,s*.352,-.152,.292,.021,.221,.016,'metal',.88);
    stripe.rotation.z=-s*.11;
    for(let j=0;j<3;j++){
      oval(mantle,'#ead395',s*(.186+j*.052),-.347,.279,.014,.014,.012,'metal');
    }
  }
  const collar=group(body,0,-.31,.321);
  oval(collar,'#23614c',0,-.025,0,.284,.125,.064,'satin',.9);
  for(const s of sides){
    const wing=group(body,s*.378,-.355,.168);
    oval(wing,'#694936',0,-.095,0,.168,.254,.124,'satin',.93,.15);
    oval(wing,'#98674a',0,-.087,.073,.126,.195,.069,'soft',.91,.2);
    for(let j=0;j<3;j++){
      const plume=oval(wing,j===1?'#e0bb83':'#c89966',s*(j-1)*.052,-.16-j*.03,.112,.047,.109,.025,'satin',.88,.16);
      plume.rotation.z=s*.2;
    }
    wings.push(wing);
  }
  // Large, layered cream eye disks give this tiny round face a clear owl silhouette.
  oval(head,'#46372f',0,.008,-.015,.535,.464,.432,'satin',.98,.045);
  oval(head,'#b18860',0,-.172,.253,.408,.273,.177,'satin',.95,.18);
  for(const s of sides){
    const tuft=group(head,s*.342,.307,-.045);
    const ear=oval(tuft,'#704936',0,.091,0,.115,.198,.09,'satin',.88,.54);
    ear.rotation.z=-s*.25;
    oval(tuft,'#d9b984',0,.083,.071,.049,.112,.026,'soft',.92);
    tufts.push(tuft);
    const patch=oval(head,ivory,s*.204,.002,.367,.222,.236,.105,'satin',.91,.12);
    patch.rotation.z=s*.055;
    oval(head,'#e9d6b1',s*.206,-.034,.443,.167,.179,.042,'soft',.98);
  }
  const lashes=eyes(head,.202,.012,.485,.105,-.126,.453,'#362631');
  // Taper the beak toward its lower tip.
  oval(head,'#cc6925',0,-.148,.443,.069,.082,.066,'satin',.92,-.52);
  oval(head,'#ffb735',0,-.119,.472,.082,.081,.076,'satin',.89,-.47);
  // A jaunty, broad-brimmed adventurer hat with its own feather and compass clasp.
  const hat=group(head,-.048,.379,.006);
  hat.rotation.z=-.11;
  oval(hat,'#20533f',0,.065,0,.294,.198,.267,'satin',.77,.51);
  oval(hat,'#2d7658',0,.105,.028,.236,.16,.226,'soft',.82,.48);
  oval(hat,'#68a970',0,.018,.11,.302,.052,.222,'satin',.78);
  oval(hat,gold,0,.023,.171,.253,.019,.025,'metal');
  const featherGroup=group(hat,.153,.18,-.003);
  const plume=oval(featherGroup,'#93ce8d',.012,.118,0,.086,.22,.032,'satin',.69,-.48);
  plume.rotation.z=-.43;
  cord(featherGroup,'#e3c982',[[0,.015,.027],[.017,.114,.031],[.06,.213,.014]],.007,'metal');
  for(let i=0;i<4;i++){
    cord(featherGroup,'#b3d092',[[.01+i*.015,.047+i*.031,.029],[.038+i*.012,.092+i*.029,.026],[.071,.137+i*.027,.012]],.004);
  }
  for(let i=-1;i<=1;i++) oval(hat,green,i*.06,-.018,.153,.043,.03,.022,'metal',.84);
  // A cape fastening, with layered metal, a star and a tiny compass centre.
  const clasp=group(body,-.022,-.296,.392);
  hoop(clasp,gold,0,0,0,.1,.018,'metal');
  oval(clasp,'#d99d47',0,0,.012,.079,.079,.03,'metal');
  const badge=star(clasp,0,0,.038,.074,'#fff0ad');
  oval(clasp,'#795532',0,0,.064,.014,.014,.009,'metal');
  // A map satchel and a hand-held wand make the profession readable at avatar size.
  cord(body,'#d3ab6d',[[-.1,-.33,.396],[-.238,-.49,.415],[-.293,-.59,.435]],.022,'satin');
  const satchel=group(body,-.284,-.575,.443);
  satchel.rotation.z=-.2;
  oval(satchel,'#9f5134',0,-.017,0,.127,.102,.046,'soft',.47);
  oval(satchel,'#ca8450',0,.022,.04,.124,.056,.03,'soft',.59);
  oval(satchel,gold,0,-.008,.07,.026,.028,.012,'metal');
  const wand=group(body,.432,-.411,.418);
  oval(wand,'#a95e30',0,.155,0,.026,.337,.026,'satin',.65);
  oval(wand,gold,0,.373,.006,.04,.064,.028,'metal');
  const wandTip=star(wand,0,.49,.006,.133,'#ffce4a');
  oval(wandTip,'#fff4ae',0,0,.028,.042,.042,.021,'light');
  oval(body,'#916443',.423,-.402,.455,.091,.075,.05,'satin',.91,.12);
  const sparkles=[
    star(body,0,0,0,.067,'#fff2ac'),
    star(body,0,0,0,.046,'#9cffff'),
    star(body,0,0,0,.051,'#ffd678')
  ];
  return {head,lashes,turn:-.075,move({t,phase,act}){
    const flutter=act*sin(phase*PI*6);
    body.position.y+=.016*sin(t*2.05)+act*.061*Math.abs(sin(phase*PI*3));
    body.rotation.z+=.014*sin(t*1.35)+act*.038*sin(phase*PI*2);
    wings.forEach((wing,i)=>{
      wing.rotation.z=sides[i]*(.27+.075*sin(t*2.2+i)+act*(.75+.45*flutter));
      wing.rotation.x=.045*sin(t*1.8+i*PI)-act*.29*Math.max(0,sin(phase*PI*4+i*PI));
    });
    tufts.forEach((tuft,i)=>tuft.rotation.z=-sides[i]*(.03+.028*sin(t*1.5+i)+act*.06));
    featherGroup.rotation.z=.03*sin(t*1.8)-act*.22*sin(phase*PI*3);
    wand.rotation.z=-.56+.055*sin(t*2)+act*.27*sin(phase*PI*4);
    wandTip.rotation.z=.13*sin(t*1.1)+act*PI*1.8;
    wandTip.scale.setScalar(.94+.07*sin(t*2)+act*.2);
    cape.rotation.z=.025*sin(t*1.55)+act*.11*sin(phase*PI*4);
    badge.rotation.z=-.08*sin(t*1.35)+act*.23*sin(phase*PI*2);
    sparkles.forEach((item,i)=>{
      item.visible=act>.075;
      const a=phase*PI*2+i*2*PI/3;
      item.position.set(.81*cos(a),.07+.86*sin(a),.42);
      item.rotation.z=2*a;
      item.scale.setScalar(act*(1.1+.28*sin(phase*PI*8+i*PI)));
    });
    feet.forEach((foot,i)=>foot.rotation.x=act*.23*sin(phase*PI*6+i*PI));
  }};
}

function clockMouse(body){
  const brass='#c99450',gold='#f5d58e',dark='#493234',coat='#75504a',muzzle='#e2bb8f';
  const head=group(body,0,.19,.018),ears=[],feet=[],gears=[];
  // A little stocky jacketed body gives the clock face its own clear silhouette.
  oval(body,'#1c3442',0,-.51,-.008,.379,.383,.34,'soft',.93,.21);
  oval(body,'#1e5964',0,-.529,.056,.334,.303,.313,'soft',.93,.2);
  // The winding key rises visibly from behind the crown.
  const key=group(body,0,.667,-.18);
  oval(key,brass,0,.038,.005,.084,.097,.066,'metal');
  oval(key,gold,0,.043,.051,.046,.052,.021,'metal');
  oval(key,brass,0,.156,.002,.039,.153,.036,'metal',.48);
  const crossbar=group(key,0,.277,0);
  for(const s of sides) hoop(crossbar,gold,s*.097,0,0,.088,.033,'metal');
  oval(crossbar,brass,0,0,.01,.046,.052,.042,'metal');
  const clock=group(body,0,-.529,.335);
  // Warm porcelain dial with a raised brass bezel, carefully sized to the torso.
  oval(clock,brass,0,0,0,.267,.267,.053,'metal');
  oval(clock,'#f5e7c2',0,0,.042,.226,.226,.031,'satin');
  hoop(clock,gold,0,0,.061,.214,.012,'metal');
  for(let i=0;i<12;i++){
    const a=2*PI*i/12;
    const mark=oval(clock,i%3===0?dark:brass,.178*sin(a),.178*cos(a),.065,
      i%3===0?.019:.012,i%3===0?.025:.019,.009,'metal');
    mark.rotation.z=-a;
  }
  const hands=group(clock,0,0,.075);
  oval(hands,dark,0,0,.01,.023,.023,.018,'metal');
  const minute=group(hands),hour=group(hands);
  oval(minute,dark,0,.073,.008,.012,.085,.009,'metal');
  oval(hour,'#71503a',0,.049,.015,.016,.061,.01,'metal');
  // A tiny pair of brass escapement gears peeks out beside the dial.
  for(const [x,y,r] of [[-.357,-.539,.085],[.357,-.539,.085]]){
    oval(body,coat,x,y,.084,.132,.176,.114,'soft');
    const gear=group(body,x,y,.193);
    hoop(gear,brass,0,0,.012,r,.018,'metal');
    for(let i=0;i<8;i++){
      const a=2*PI*i/8;
      oval(gear,gold,(r+.009)*sin(a),(r+.009)*cos(a),.013,.017,.024,.016,'metal').rotation.z=-a;
    }
    oval(gear,brass,0,0,.027,.026,.026,.014,'metal');
    gears.push(gear);
  }
  // Large circular ears read as ears first, with a layered mechanical inset.
  for(const s of sides){
    const ear=group(head,s*.468,.326,-.005);
    oval(ear,dark,0,.07,0,.276,.28,.16,'soft',.96);
    hoop(ear,brass,0,.07,.105,.201,.024,'metal');
    oval(ear,'#b67866',0,.07,.097,.145,.15,.065,'satin',.92);
    oval(ear,'#e0a27c',0,.071,.148,.071,.083,.029,'soft');
    oval(ear,gold,s*.13,.071,.13,.031,.031,.021,'metal');
    ears.push(ear);
  }
  oval(head,coat,0,0,0,.582,.482,.442,'soft',.94,.1);
  // A broad cream cheek-and-snout mask gives the mouse a gentle expression.
  oval(head,muzzle,0,-.154,.272,.427,.28,.19,'soft',.96,.14);
  oval(head,'#f1d5aa',0,-.204,.364,.202,.147,.115,'soft',.94,.12);
  const lashes=eyes(head,.211,.018,.48,.105,-.165,.419,'#30232b');
  oval(head,'#593037',0,-.198,.477,.06,.043,.04,'satin',.93,-.21);
  for(const s of sides){
    cord(head,'#481e2d',[[0,-.229,.48],[s*.044,-.264,.475],[s*.087,-.242,.466]],.012);
    for(const i of sides) cord(head,'#dbb17e',[
      [s*.338,-.2+i*.019,.413],[s*.456,-.201+i*.036,.363],[s*.61,-.212+i*.071,.31]
    ],.008,'satin');
  }
  // A single neat monocle rims the left eye and its fine chain stops at the cheek.
  const monocle=group(head,-.211,.018,.489);
  hoop(monocle,gold,0,0,.025,.138,.016,'metal');
  oval(monocle,gold,-.101,.108,.027,.026,.026,.017,'light');
  cord(head,brass,[[-.316,-.113,.462],[-.353,-.183,.435],[-.332,-.248,.389]],.008,'metal');
  // A slim spring tail curls out from behind the right side.
  const tail=group(body,.316,-.665,.03);
  cord(tail,'#b98561',[[0,0,0],[.11,-.037,.024],[.2,-.013,.015],[.28,.066,.018],[.374,.057,.012],[.423,-.023,.008],[.366,-.09,.003],[.286,-.052,0]],.028,'metal');
  oval(tail,gold,0,0,.035,.041,.041,.025,'metal');
  // Short rounded boots with a polished brass toe.
  for(const s of sides){
    const foot=group(body,s*.166,-.758,.174);
    oval(foot,dark,0,-.081,0,.12,.148,.14,'soft',.9);
    oval(foot,brass,0,-.117,.118,.103,.052,.066,'metal');
    feet.push(foot);
  }
  return {head,lashes,turn:-.1,move({t,phase,act}){
    const wave=t*1.02+act*phase*PI*1.5;
    body.position.y+=.021*sin(t*2.3)+act*.034*Math.abs(sin(phase*PI*3));
    body.rotation.z+=.016*sin(t*1.8)+act*.043*sin(phase*PI*2);
    head.rotation.z+=.028*sin(t*1.5)+act*.045*sin(phase*PI*2);
    ears.forEach((e,i)=>e.rotation.z=sides[i]*(.025+.027*sin(t*1.3+i)+act*.1*sin(phase*PI*4)));
    gears[0].rotation.z=wave;
    gears[1].rotation.z=-wave*1.2;
    clock.rotation.z=.022*sin(t*.52)+act*.08*sin(phase*PI*2);
    minute.rotation.z=-1.047-t*.105-PI*2*phase;
    hour.rotation.z=.96-t*.00875+act*.4;
    key.rotation.z=.045*sin(t*2.1)+act*.28*sin(phase*PI*4);
    crossbar.rotation.y=.39*sin(t*1.4)+2*PI*phase;
    tail.rotation.z=.12*sin(t*1.8)+act*.16*sin(phase*PI*4);
    feet.forEach((f,i)=>f.rotation.x=act*.21*sin(phase*PI*6+i*PI));
  }};
}

// The whole macaron turns with its face. The two wings pivot from the
// filling, independently of the sugar shell, and the topping lags a hop.
function macaron(body){
  const head=group(body,0,.006,0);
  const pink='#ff83a5',berry='#de2258',cream='#fff6df',mint='#51d7bd';
    oval(head,'#f0628b',0,-.495,0,.66,.196,.562,'soft',.74,-.1);
    oval(head,berry,0,-.36,0,.648,.076,.546,'satin',.65);
    oval(head,cream,0,-.232,0,.61,.11,.52,'soft',.74);
  // Fluted buttercream and a frilled edge on the two almond biscuits.
  for(let i=0;i<16;i++){
    const a=2*PI*i/16;
      const swirl=oval(head,cream,.545*sin(a),-.236,.456*cos(a),.151,.111,.13);
    swirl.rotation.z=.37*cos(a);
    for(const s of sides){
        const edge=oval(head,s>0?'#ff779a':'#f96c94',.592*sin(a),-.239+s*.133,.493*cos(a),.136,.053,.092,'soft',.78);
      edge.rotation.y=a;
    }
  }
  oval(head,pink,0,.143,0,.693,.355,.581,'soft',.8,.112);
  const lashes=eyes(head,.249,.154,.55,.084,.053,.523,'#331333');
  // A smiling mouth with a peach tongue and a curved rim of chocolate.
  oval(head,'#5a1935',0,.088,.583,.083,.068,.022,'soft',.81,-.18);
  oval(head,'#ff657f',0,.06,.6,.047,.03,.009);
  for(const s of sides){
    oval(head,'#ffebcd',s*.356,.061,.549,.019);
    oval(head,'#ffe2d7',s*.393,.08,.525,.011);
  }
  const arms=[],wings=[];
  for(const s of sides){
    const arm=group(head,s*.578,-.224,.224);
    oval(arm,cream,s*.05,-.016,.079,.102,.132,.107,'soft',.95,-.13);
    arms.push(arm);
    const wing=group(head,s*.51,-.115,-.12);
    oval(wing,mint,s*.236,.16,0,.166,.343,.081,'satin',.87,-.28).rotation.z=-s*.81;
    oval(wing,'#a2ffe9',s*.26,.15,.035,.098,.265,.06,'satin',.9,-.34).rotation.z=-s*.81;
    oval(wing,'#62d6d5',s*.254,-.039,0,.208,.119,.068,'satin').rotation.z=-s*.13;
    wings.push(wing);
  }
  const feet=paws(head,'#e44276',.257,-.672,.096,.154);
  const crown=group(head,-.02,.401,.016);
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    const dollop=oval(crown,cream,.21*sin(a),.075,.16*cos(a),.133,.163,.138,'satin',.92,.24);
    dollop.rotation.set(-.34*sin(a),0,.34*cos(a));
  }
  const fruit=group(crown,.021,.344,.055);
  fruit.rotation.z=-.225;
  oval(fruit,'#f1274e',0,0,0,.21,.226,.193,'satin',.94,-.2);
  for(let i=-1;i<=1;i++){
    const y=i*.092, radius=Math.sqrt(1-(y/.226)**2)*(1+y*.85);
    for(let j=-2;j<=2;j++){
      const a=j*.61+i*.22;
      oval(fruit,'#ffcf78',.208*radius*sin(a),y,.194*radius*cos(a),.012,.022,.014);
    }
  }
  for(let i=-2;i<=2;i++){
    const leaf=oval(fruit,i%2?'#087b56':'#39b664',i*.053,.192,.043,.047,.104,.037,'satin',.93,.32);
    leaf.rotation.set(.68,0,-i*.77);
  }
  const sweets=['#ff476b','#7b60e5','#ffbd39','#34e5d0','#ff7fb9','#ffe577'].map((color,i)=>
    oval(body,color,0,0,0,.026,.062,.026,'satin',.74));
  return {head,lashes,turn:-.083,move({t,phase,act}){
    const wave=sin(phase*PI*4),jump=act*(.5-.5*cos(phase*PI*6));
    const spin=Math.min(1,Math.max(0,(phase-.24)/.52));
    body.rotation.y+=PI*2*spin*spin*(3-2*spin);
    // Balance the tall fruit with the space under the feet, even at the
    // top of a jump when the character is looking up.
    body.position.y+=-.075+.042*sin(t*2.31)+jump*.101;
    body.rotation.z+=.082*sin(t*1.9)+.126*act*wave;
    body.scale.y*=1-.066*act+.048*jump;
    crown.rotation.z=-.16+.06*cos(t*2.31)+act*wave*.1;
    for(let i=0;i<2;i++){
      const s=sides[i];
      wings[i].rotation.y=s*(.36+(.31+.22*act)*sin(t*8.6));
      wings[i].rotation.z=s*(.125*sin(t*8.6)+.33*jump);
      arms[i].rotation.z=s*(.5+.22*sin(t*2.6+i)+1.01*jump);
      feet[i].rotation.x=.17*sin(3*t+i*PI)+jump*.39;
    }
    sweets.forEach((piece,i)=>{
      piece.visible=act>.04;
      const a=i*PI/3+t*2, r=.79+act*.16;
      piece.position.set(r*cos(a),r*.96*sin(a),.4*cos(a*3));
      piece.rotation.z=a*2;
      piece.scale.set(.026*act,.062*act,.026*act);
    });
  }};
}

const actors={spring:rabbit,summer:penguin,autumn:fox,winter:bird,skeleton:jelly,cyberpunk:cat,quest:questOwl,clockwork:clockMouse,candy:macaron};

function createCompanion(key){
  const root=group(),body=group(root);
  const {head,lashes,turn,move}=actors[key](body);
  const home=head.position.clone();
  return {root,pose({time=0,age=0,action='idle',still=false,blink=0,lookX=0,lookY=0}){
    const t=still?0:time;
    const duration=actionDuration[action];
    const phase=still||!duration?0:Math.min(1,age/duration);
    const act=sin(PI*phase)**2;
    const cheer=action==='celebrate'?act:0;
    root.scale.setScalar(1-.066*cheer);
    const nod=action==='encourage'?act:0;
    body.position.y=-.036+.012*sin(t*3.2)+cheer*.038;
    body.rotation.set(0,turn+.078*sin(t*1.93),.026*sin(t*2.3)+cheer*.19*sin(phase*PI*4));
    body.scale.y=1+.018*sin(t*3.2);
    head.position.copy(home);
    head.rotation.set(.031*sin(t*2.3)+nod*.23*(.6-.4*cos(phase*PI*6)),.047*sin(t*1.6),.047*cos(t*1.91));
    if(!still){
      head.rotation.y+=lookX*.19;
      head.rotation.x+=lookY*.132;
    }
    for(const lid of lashes) lid.scale.y=still?1:Math.max(.09,1-blink);
    move({t,phase,act});
  }};
}

export { createCompanion };
