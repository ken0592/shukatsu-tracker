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

function spellbook(body){
  const head=group(body,0,.015,0),gold='#e8bd66',bright='#fff0b2';
  const ink='#177a78',paper='#f9e4b9';
  head.scale.setScalar(1.15);
  const book=group(head,0,0,0);
  // The emerald leather case projects beyond the page block like a real cover.
  for(const s of sides){
    const cover=group(book,s*.035,-.028,-.053);
    cover.rotation.y=-s*.1;
    oval(cover,'#173b36',s*.3,0,0,.373,.461,.068,'satin',.45,.055);
    oval(cover,'#23604b',s*.3,0,.039,.349,.436,.021,'soft',.45,.045);
    oval(cover,'#bb9250',s*.3,0,.054,.335,.422,.009,'metal',.48);
    oval(cover,'#244f3e',s*.3,0,.062,.321,.409,.009,'satin',.5);
    hoop(cover,gold,s*.3,-.294,.073,.046,.009,'metal');
    hoop(cover,gold,s*.3,.294,.073,.046,.009,'metal');
    for(const x of [s*.588,s*.055]){
      for(const y of [-.345,.345]){
        const jewel=star(cover,x,y,.083,.039,bright);
        jewel.rotation.z=s*.14;
      }
    }
    // Fine gold ornament along the leather corner flanges.
    cord(cover,gold,[[s*.578,-.275,.082],[s*.555,-.317,.084],[s*.507,-.343,.083]],.006,'metal');
    cord(cover,gold,[[s*.578,.275,.082],[s*.555,.317,.084],[s*.507,.343,.083]],.006,'metal');
  }
  // A rounded leather hinge, tooled with raised brass bands.
  oval(book,'#102d2d',0,-.028,.036,.068,.453,.091,'satin',.75,.12);
  oval(book,'#bd9253',0,-.028,.081,.024,.418,.012,'metal',.68);
  for(const y of [-.3,-.15,0,.15,.3]){
    hoop(book,gold,0,y,.081,.044,.007,'metal',true);
  }
  // A page underneath remains visible while the illustrated leaf flips.
  const under=group(book,.035,-.028,.012);
  under.rotation.y=-.095;
  oval(under,'#f3ce94',.295,0,.008,.306,.403,.027,'soft',.43);
  star(under,.295,.066,.065,.134,'#d78329');
  for(const y of [-.16,-.228,-.296]){
    cord(under,ink,[[.125,y,.045],[.29,y-.008,.046],[.44,y,.045]],.007,'satin');
  }
  let pageTurn;
  const runeBurst=[];
  for(const s of sides){
    const pages=group(book,s*.035,-.028,.029);
    pages.rotation.y=-s*.095;
    oval(pages,'#c5ae85',s*.295,0,-.006,.313,.409,.044,'satin',.43,.035);
    oval(pages,'#e3d2af',s*.294,0,-.06,.294,.387,.008,'satin',.44,.035);
    oval(pages,paper,s*.294,0,.022,.299,.394,.019,'soft',.45,.035);
    const page=group(pages,s*.29,0,.043);
    // The two facing pages form a miniature star atlas.
    const dial=group(page,0,.048,.027);
    oval(dial,'#12475a',0,0,0,.177,.177,.013,'soft');
    hoop(dial,'#d7882d',0,0,.004,.176,.013,'metal');
    hoop(dial,'#ffd056',0,0,.01,.146,.004,'metal');
    for(let i=0;i<8;i++){
      const angle=i*PI/4;
      oval(dial,bright,.155*sin(angle),.155*cos(angle),.017,.009);
    }
    if(s<0){
      star(dial,0,0,.03,.116,'#ffc849');
      oval(dial,'#e04429',0,0,.065,.033,.033,.015,'satin');
    }else{
      oval(dial,'#ffcb51',-.023,0,.021,.102,.102,.012,'light');
      oval(dial,'#12475a',.022,.026,.035,.094,.091,.011,'soft');
      runeBurst.push(star(dial,.063,.046,.056,.051,'#fff399'));
    }
    for(let row=0;row<3;row++){
      const y=-.19-.055*row, w=row===2?.085:.148;
      cord(page,ink,[[-w,y,.021],[0,y-.008,.019],[w,y,.021]],.007,'satin');
    }
    for(const x of [-.122,.122]){
      oval(page,'#cb8235',x,.302,.024,.074,.009,.006,'metal');
    }
    star(page,0,.302,.026,.052,'#ed7754');
    const sigil=star(page,s*.224,.325,.025,.047,'#39c6bd');
    if(s>0) runeBurst.push(sigil);
    for(const y of [-.365,.365]){
      const corner=group(page,s*.269,y,.021);
      hoop(corner,gold,0,0,0,.033,.006,'metal');
      oval(corner,'#35bdb5',0,0,.006,.009,.009,.005,'light');
    }
    if(s>0) pageTurn=pages;
  }
  // A scarlet silk page marker escapes below the gilded spine.
  const bookmark=group(book,.008,-.205,.115);
  cord(bookmark,'#b4323c',[[0,0,0],[.018,-.13,.006],[.014,-.265,.013],[.046,-.342,.018]],.017,'satin');
  oval(bookmark,'#e2a95b',.046,-.35,.019,.018,.029,.012,'metal');
  // A floating feather quill balances the silhouette and follows the magic.
  const quill=group(head,.557,.363,.115);
  const feather=oval(quill,'#44cfc9',.012,.108,0,.071,.236,.029,'satin',.61,-.42);
  feather.rotation.z=-.24;
  cord(quill,bright,[[-.074,-.022,.026],[.002,.092,.043],[.077,.253,.017]],.009,'satin');
  for(let i=0;i<3;i++){
    cord(quill,'#c79368',[[.003,.042+i*.047,.033],[.043,.083+i*.047,.023],[.069,.104+i*.047,.018]],.004);
  }
  const quillNib=group(quill,-.074,-.022,.026);
  const nib=oval(quillNib,'#e7c579',0,-.05,0,.025,.085,.012,'metal',.67);
  nib.rotation.z=.5;
  // Three independently sized stars make a small cyan and amber constellation.
  const sparkles=[
    star(head,-.64,.24,.16,.06,bright),
    star(head,.65,.25,.15,.055,'#6fe7db'),
    star(head,-.62,-.36,.14,.052,'#63d5cd')
  ];
  const sparkleSizes=sparkles.map(item=>item.scale.clone());
  const runeSizes=runeBurst.map(item=>item.scale.clone());
  const turn=0;
  return {head,lashes:[],turn,move({t,phase,act}){
    const open=act*2.58;
    pageTurn.rotation.y=-.095-open;
    pageTurn.rotation.x=.025*sin(t*1.1)+act*.055*sin(phase*PI*4);
    pageTurn.rotation.z=act*.045*sin(phase*PI*6);
    // Cyan light travels across the spread while the raised page turns.
    runeBurst.forEach((item,i)=>{
      item.rotation.z=.06*sin(t*1.8+i*.9)+act*.14*sin(phase*PI*4+i);
      item.scale.copy(runeSizes[i]).multiplyScalar(.96+.04*sin(t*2+i));
    });
    quill.rotation.z=-.12+.06*sin(t*1.4)+act*.3*sin(phase*PI*4);
    quill.rotation.y=.05*sin(t*1.2)-act*.22*sin(phase*PI*2);
    feather.rotation.z=-.24+.03*sin(t*2.1)+act*.16*sin(phase*PI*4);
    nib.rotation.z=.5+.12*sin(t*1.6)+act*.18;
    bookmark.rotation.z=.025*sin(t*1.8)+act*.14*sin(phase*PI*3);
    sparkles.forEach((item,i)=>{
      const a=t*.72+i*2*PI/3+act*1.3;
      item.visible=true;
      item.position.set([-.64,.65,-.62][i]+.035*cos(a),[.24,.25,-.36][i]+.035*sin(a),.16);
      item.rotation.z=a*1.4;
      item.scale.copy(sparkleSizes[i]).multiplyScalar(.78+.22*act*sin(phase*PI*6+i*PI));
    });
    body.position.y+=.008*sin(t*2.15)+act*.025*sin(phase*PI*2);
    body.rotation.z+=act*.026*sin(phase*PI*4);
  }};
}

function orrery(body){
  const brass='#a66c36',gold='#f2c56f',pale='#ffedaf';
  const ocean='#126e93',teal='#08736f',emerald='#38ab78',mint='#80eed5';
  const center=group(body,0,.1,0);

  // A precise, tiered observatory pedestal grounds the floating mechanism.
  oval(body,'#294352',0,-.739,0,.36,.075,.284,'metal',.86);
  hoop(body,gold,0,-.738,0,.327,.019,'metal',true);
  oval(body,'#ae7842',0,-.677,0,.275,.062,.225,'metal',.83);
  oval(body,'#293e4b',0,-.642,0,.224,.045,.184,'satin',.82);
  hoop(body,pale,0,-.634,0,.183,.012,'metal',true);
  oval(body,brass,0,-.403,-.07,.038,.274,.045,'metal');
  oval(body,gold,0,-.273,-.047,.075,.054,.078,'metal');
  oval(body,'#43767b',0,-.253,-.045,.051,.031,.056,'satin');

  // Interlinked tilted hoops encircle the suspended jewel-toned globe.
  const outer=group(center),middle=group(outer),inner=group(middle);
  const outerHoop=hoop(outer,gold,0,0,0,.726,.032,'metal');
  outerHoop.rotation.set(.88,.12,.15);
  const middleHoop=hoop(middle,'#66c4b4',0,0,0,.616,.027,'metal');
  middleHoop.rotation.set(-.79,.22,.29);
  const innerHoop=hoop(inner,pale,0,0,0,.512,.024,'metal');
  innerHoop.rotation.set(.42,-.7,-.18);
  // Four bright bearings catch the light where the armillary turns.
  const bearings=[];
  for(const [x,y,z] of [[0,.724,0],[0,-.724,0],[.724,0,0],[-.724,0,0]]){
    const pin=group(outer,x,y,z);
    oval(pin,brass,0,0,0,.065,.065,.055,'metal');
    oval(pin,pale,0,0,.033,.035,.035,.022,'light');
    bearings.push(pin);
  }

  // The blue-green planet has raised emerald land, polished ocean and fine
  // orbital engravings, all kept small enough to read at avatar size.
  const globe=group(inner);
  oval(globe,ocean,0,0,0,.336,.336,.336,'metal',.96,.025);
  oval(globe,teal,0,.006,.224,.261,.256,.122,'satin',.92,.035);
  for(const [x,y,w,h,a] of [
    [-.079,.092,.064,.083,-.47],[.051,.128,.076,.038,.18],
    [.104,.023,.056,.094,.4],[-.033,-.057,.102,.044,-.34],[.075,-.12,.044,.035,.3]
  ]){
    const land=oval(globe,emerald,x*1.19,y*1.19,.305,w*1.19,h*1.19,.031,'soft',.88,.1);
    land.rotation.z=a;
  }
  const latitude=hoop(globe,mint,0,0,.02,.335,.008,'light');
  latitude.rotation.set(.72,.14,.22);
  const longitude=hoop(globe,'#72d9bd',0,0,.02,.335,.007,'satin');
  longitude.rotation.set(1.18,-.21,.61);
  const equator=hoop(globe,pale,0,0,.015,.341,.012,'metal');
  equator.rotation.set(.07,.2,.035);

  // Two tiny moons revolve on independent carriers just outside the globe.
  const orbit=group(center);
  const moon=group(orbit,.427,.02,.028);
  oval(moon,pale,0,0,0,.071,.071,.064,'metal');
  oval(moon,'#b6f4df',0,.009,.048,.045,.045,.023,'light');
  const pearl=group(orbit,-.35,.177,-.01);
  oval(pearl,'#c5faf0',0,0,0,.046,.046,.042,'glass');
  const satelliteHoop=hoop(orbit,'#d7ae6f',0,0,0,.427,.008,'metal');
  satelliteHoop.rotation.set(.88,-.06,.22);

  // A small number of clear star jewels keep the silhouette airy and legible.
  const starA=star(center,0,0,0,.064,pale);
  const starB=star(center,0,0,0,.047,mint);
  const shimmer=oval(globe,'#ffffff',0,0,0,.026,.026,.014,'light');
  const planets=[starA,starB];
  const homes=[[.79,.24,.36],[-.73,-.17,.47]];
  const gearTeeth=[];
  for(let i=0;i<12;i++){
    const a=2*PI*i/12;
    const tooth=oval(body,gold,.258*sin(a),-.71,.194*cos(a),.022,.044,.025,'metal');
    tooth.rotation.z=-a;
    gearTeeth.push(tooth);
  }
  return {head:center,lashes:[],turn:0,move({t,phase,act}){
    const spin=t*.8+act*phase*PI*2;
    outer.rotation.set(.14+.045*sin(t*.7),t*.28,.06+.07*sin(t*.49));
    middle.rotation.set(.76+.09*sin(t*.43),-.24-t*.35,.13+.06*cos(t*.38));
    inner.rotation.set(-.6+.08*cos(t*.31),.2+t*.43,.48+.08*sin(t*.55));
    globe.rotation.set(.12*sin(t*.36),t*.22,.07*sin(t*.46));
    orbit.rotation.set(.17+.09*sin(t*.68),spin,.1*cos(t*.37));
    moon.rotation.z=.23*sin(t*1.35);
    pearl.rotation.z=-.3*sin(t*1.14);
    center.rotation.z=.021*sin(t*.62)+act*.18*sin(phase*PI*2);
    center.position.y=.1+.013*sin(t*.91)+act*.04*Math.abs(sin(phase*PI*2));
    outerHoop.scale.setScalar(1+act*.024*sin(phase*PI*6));
    shimmer.position.set(-.11+.045*sin(t*1.13),.16+.04*sin(t*1.57),.296);
    shimmer.scale.setScalar(.018+act*.065);
    shimmer.userData.glow=act*.68;
    const sparkle=act*(.34+.3*sin(phase*PI*8));
    planets.forEach((item,i)=>{
      const a=t*(i?-.54:.41)+phase*PI*2*act+i*PI;
      item.position.set(homes[i][0]*cos(a),homes[i][1]+.09*sin(a),homes[i][2]);
      item.rotation.z=t*(i?-.83:.67)+act*phase*PI*3;
      item.scale.setScalar(.86+sparkle*(i?.48:.6));
    });
    bearings.forEach((pin,i)=>pin.rotation.z=t*(i%2?-.24:.24)+act*.18*sin(phase*PI*4+i));
    gearTeeth.forEach((tooth,i)=>tooth.rotation.y=.06*sin(t*1.7+i*PI/6));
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
  const cookies=sides.map(()=>{
    const cookie=group(body);
    oval(cookie,'#b95a23',0,0,-.018,.155,.155,.04,'soft',.88);
    oval(cookie,'#ffba59',0,0,.008,.151,.151,.05,'soft',.89);
    for(const [x,y] of [[-.067,.05],[.04,.089],[.075,-.038],[-.037,-.069],[.007,.008]]){
      oval(cookie,'#50201b',x,y,.05,.027,.024,.018,'satin',.84);
    }
    return cookie;
  });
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
    cookies.forEach((cookie,i)=>{
      const s=sides[i], angle=phase*PI*2;
      cookie.position.set(s*(.78+.12*cos(angle*2)),s*.54*sin(angle)+.11,.26);
      cookie.rotation.set(.32*sin(angle*3),-body.rotation.y+.43*cos(angle*2),s*angle*2);
      cookie.scale.setScalar(act);
    });
    sweets.forEach((piece,i)=>{
      piece.visible=act>.04;
      const a=i*PI/3+t*2, r=.79+act*.16;
      piece.position.set(r*cos(a),r*.96*sin(a),.4*cos(a*3));
      piece.rotation.z=a*2;
      piece.scale.set(.026*act,.062*act,.026*act);
    });
  }};
}

const actors={spring:rabbit,summer:penguin,autumn:fox,winter:bird,skeleton:jelly,cyberpunk:cat,quest:spellbook,clockwork:orrery,candy:macaron};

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
