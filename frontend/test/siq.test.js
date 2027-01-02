import test from 'node:test'
import assert from 'node:assert/strict'
import {DOMParser} from '@xmldom/xmldom'
import {ZipWriter,BlobWriter,TextReader} from '@zip.js/zip.js'
import {readPack} from '../src/siq.js'
import {clipState,percentLoaded} from '../src/siMedia.js'

globalThis.DOMParser=DOMParser

const item=(value,attrs='')=>`<item ${attrs}>${value}</item>`
const content=(name,body)=>`<param name="${name}" type="content">${body}</param>`
const question=({type='simple',price=100,body=content('question',item('Вопрос')),answer='<answer>Ответ</answer>'}={})=>
  `<question price="${price}" type="${type}"><params>${body}</params><right>${answer}</right></question>`
const options=(list,type='text')=>'<param name="answerType">select</param><param name="answerOptions" type="group">'+
  list.map(([label,value])=>content(label,item(value,type==='text'?'waitForFinish="False"':`type="${type}" isRef="True"`))).join('')+'</param>'

async function read(questions,{files=[],round='standart'}={}){
  const zip=new ZipWriter(new BlobWriter(),{useWebWorkers:false})
  const base=question({price:500})
  await zip.add('content.xml',new TextReader(`<?xml version="1.0"?><package name="Тест" version="5" xmlns="https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd"><rounds>
    <round name="1" type="${round}"><themes><theme name="Тема"><questions>${questions.join('')}</questions></theme></themes></round>
    <round name="2" type="standart"><themes><theme name="Запас"><questions>${base}</questions></theme></themes></round>
  </rounds></package>`))
  for(const name of files)await zip.add(name,new TextReader('data'))
  const pack=await readPack(await zip.close())
  return {...pack,first:round==='final'?pack.payload.finals:pack.payload.boards.length>1?pack.payload.boards[0]:[]}
}

test('question kinds and aliases',async()=>{
  const types={simple:'simple',withButton:'simple',stake:'stake',stakeAll:'stakeAll',secret:'secret',secretPublicPrice:'secretPublicPrice',
    secretNoQuestion:'secretNoQuestion',noRisk:'noRisk',forYourself:'noRisk',forAll:'forAll',auction:'stake',sponsored:'noRisk',cat:'secret'}
  const {first,notes}=await read(Object.keys(types).map(type=>question({type})))
  assert.deepEqual(first.map(q=>q.kind),Object.values(types))
  assert.equal(notes.length,0)
})

test('unknown kind is reported',async()=>{
  const {first,notes}=await read([question({type:'custom'})])
  assert.equal(first[0].kind,'simple')
  assert.match(notes[0].reason,/custom/)
})

test('options: the right answer may be a label or the option text',async()=>{
  const body=content('question',item('Вопрос'))+options([['A','ПРАВДА'],['B','ЛОЖЬ']])
  const {first}=await read(['B','b','ложь'].map(a=>question({type:'forAll',body,answer:`<answer>${a}</answer>`})))
  assert.equal(first.length,3)
  for(const q of first){
    assert.equal(q.right,'B')
    assert.equal(q.answer,'B · ЛОЖЬ')
    assert.deepEqual(q.options[0],{label:'A',text:'ПРАВДА',media:null})
    assert.equal(q.question,'Вопрос')
  }
})

test('image options keep their files apart from the question',async()=>{
  const body=content('question',item('q.png','type="image" isRef="True"'))+options([['A','a.png'],['B','b.png']],'image')
  const {first}=await read([question({body,answer:'<answer>A</answer>'})],{files:['Images/q.png','Images/a.png','Images/b.png']})
  assert.deepEqual(first[0].media,['image','image','image'])
  assert.deepEqual(first[0].options.map(o=>o.media),[1,2])
  assert.equal(first[0].answer,'A')
})

test('skipped questions come with a place and a reason',async()=>{
  const choice=content('question',item('Вопрос'))+options([['A','Да'],['B','Нет']])
  const {skipped,first}=await read([
    question({price:1,answer:'<answer/>'}),
    question({price:2,body:content('question',item('no.png','type="image" isRef="True"'))}),
    question({price:3,body:choice,answer:'<answer>Может быть</answer>'}),
    question({price:4,body:content('question',item('page.html','type="html" isRef="True"'))}),
    question({price:5})
  ])
  assert.equal(first.length,1)
  assert.deepEqual(skipped.map(s=>[s.round,s.topic,s.price]),['1','2','3','4'].map(p=>['1','Тема',p]))
  const reasons=[/не указан/,/no\.png/,/не совпадает/,/html/]
  skipped.forEach((s,i)=>assert.match(s.reason,reasons[i]))
})

test('answer time, secret price range and final',async()=>{
  const price=(min,max,step)=>`<param name="price" type="numberSet"><numberSet minimum="${min}" maximum="${max}" step="${step}"/></param>`
  const body=content('question',item('Вопрос'))
  const {first}=await read([
    question({price:100,body:body+'<param name="answerDuration">30</param>'}),
    question({price:700,type:'secret',body:body+price(0,0,0)}),
    question({price:200,type:'secret',body:body+price(100,300,100)})
  ])
  assert.equal(first[0].limit,30)
  assert.deepEqual(first[1].prices,[100,700])
  assert.deepEqual(first[2].prices,[100,200,300])
  const final=await read([question({type:'stake',body:body+options([['A','Да'],['B','Нет']]),answer:'<answer>A</answer>'})],{round:'final'})
  assert.equal(final.first[0].kind,'stakeAll')
  assert.equal(final.first[0].right,'A')
})

test('number and point answers',async()=>{
  const body=type=>content('question',item('Вопрос'))+`<param name="answerType">${type}</param><param name="answerDeviation">2</param>`
  const picture=content('question',item('Где?')+item('map.png','type="image" isRef="True"'))+
    '<param name="answerType">point</param><param name="answerDeviation">0.05</param>'
  const {first,notes,skipped}=await read([
    question({body:body('number'),answer:'<answer>1945</answer>'}),
    question({body:body('number'),answer:'<answer>много</answer>'}),
    question({body:picture,answer:'<answer>0.34,0.5,1.78</answer>'}),
    question({body:picture,answer:'<answer>Париж</answer>'}),
    question({body:body('point'),answer:'<answer>0.1,0.1</answer>'})
  ],{files:['Images/map.png']})
  assert.deepEqual([first[0].mode,first[0].right,first[0].deviation,first[0].answer],['number','1945',2,'1945 (±2)'])
  assert.equal(first[1].mode,undefined)
  assert.match(notes[0].reason,/не число/)
  assert.deepEqual([first[2].mode,first[2].right,first[2].deviation],['point','0.34,0.5,1.78',.05])
  assert.match(skipped[0].reason,/не указана точка/)
  assert.match(skipped[1].reason,/нет картинки/)
})

test('answer media stays behind the question and options',async()=>{
  const body=content('question',item('q.png','type="image" isRef="True"'))+options([['A','a.png'],['B','b.png']],'image')+
    content('answer',item('Пояснение')+item('song.mp3','type="audio" isRef="True" duration="00:00:20"')+item('no.png','type="image" isRef="True"'))
  const {first,notes}=await read([question({body,answer:'<answer>A</answer>'})],{files:['Images/q.png','Images/a.png','Images/b.png','Audio/song.mp3']})
  assert.deepEqual(first[0].media,['image','image','image','audio'])
  assert.deepEqual([first[0].reveal,first[0].showtime,first[0].comment],[3,20,'Пояснение'])
  assert.match(notes[0].reason,/no\.png/)
})

test('old packs: answer after a marker',async()=>{
  const old='<question price="100"><scenario><atom>Кто?</atom><atom type="marker"/><atom type="image">@a.png</atom></scenario><right><answer>Он</answer></right></question>'
  const {first}=await read([old],{files:['Images/a.png']})
  assert.deepEqual([first[0].question,first[0].media,first[0].reveal,first[0].showtime],['Кто?',['image'],0,5])
})

test('html pages are files, links are reported',async()=>{
  const html=(value,ref)=>question({body:content('question',item(value,`type="html" isRef="${ref}"`))})
  const {first,skipped}=await read([html('game.html','True'),html('https://example.com','False')],{files:['Html/game.html']})
  assert.deepEqual(first[0].media,['html'])
  assert.match(skipped[0].reason,/по ссылке/)
})

test('progress counts files that are still on their way to the server',()=>{
  const files=[{id:'a',size:100},{id:'b',size:300}]
  assert.equal(percentLoaded({files,ready:2,total:4},id=>id==='a'?100:0),12)
  assert.equal(percentLoaded({files,ready:2,total:2},()=>300),100)
  assert.equal(percentLoaded({files:[],ready:0,total:3},()=>0),0)
  assert.equal(percentLoaded({files:[],ready:0,total:0},()=>0),100)
})

test('media goes one after another by the server clock',()=>{
  const clip={at:10000,pos:0}
  assert.deepEqual(clipState(clip,[],5,9900),{run:false,target:0,wait:100})
  assert.deepEqual(clipState(clip,[],5,12000),{run:true,target:2,wait:250})
  assert.deepEqual(clipState(clip,[3],5,12900),{run:false,target:0,wait:100})
  assert.deepEqual(clipState(clip,[3],5,14000),{run:true,target:1,wait:250})
  assert.equal(clipState(clip,[],5,16000).run,false)
  assert.deepEqual(clipState({at:null,pos:2},[],5,16000),{run:false,target:2,wait:250})
  assert.equal(clipState(clip,[undefined],5,14000).run,false)
  assert.equal(clipState(null,[],5,14000).run,false)
})