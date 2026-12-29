import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchHome,notes,pictureURL,profile,works} from './rinspace.mjs';

const id='2065328952330686464';
const author={username:'lunifans',id,display_name:'Lunifans',mobile:'private',about_html:'<script>unsafe</script>'};
const article={authorUid:id,id:'25',title:'Test A',type:'blog',status:'published',publishedAt:'2026-12-20T00:00:00Z'};

test('only expose selected public profile fields and bind to the right author',()=>{
  const a=profile(author);
  assert.equal(a.name,'Lunifans');
  assert.equal('mobile' in a,false);
  assert.equal('about_html' in a,false);
  assert.throws(()=>profile({...author,id:'100'}));
});

test('paginate irrespective of count, exclude drafts and foreign works, deduplicate',async()=>{
  const data = [[article, {...article,id:'26',status:'draft'}],
    [{...article,id:'9',authorUid:'123'}, {...article,id:'5',title:'代数群'}],[article]];
  const result=await works('blog',async path=>{
    const params=new URL(path,'https://rinspace.com').searchParams;
    assert.equal(params.get('username'),'lunifans');
    assert.equal(params.has('include_drafts'),false);
    const page=Number(params.get('page'));
    return {page, pageSize:2, count:2, items:data[page-1]};
  });
  assert.deepEqual(result.map(x=>x.id),['25','5']);
  assert.equal(result[0].url,'https://rinspace.com/a/25/test-a');
});

test('invalid or looping feeds cannot overwrite the site',async()=>{
  await assert.rejects(works('blog',async()=>({error:true})));
  await assert.rejects(works('blog',async path=>({page:Number(new URL(path,'https://rinspace.com').searchParams.get('page')),pageSize:1,items:[article]})));
  await assert.rejects(fetchHome(async path=>path.startsWith('/api/personal/')?author:{page:1,pageSize:50,items:[]}));
});
test('public status excerpts are text only, omit replies and non-public entries',()=>{
  const entry={id:'77',visibility:'public',createdAt:article.publishedAt,content:'<p>one &amp; two</p><script>bad</script>'};
  const result=notes({items:[entry,{...entry,visibility:'unlisted'},{...entry,visibility:'private'},{...entry,content:'<p><a>@someone</a> reply</p>'},{...entry,spoilerText:'hidden'}]});
  assert.deepEqual(result.map(n=>n.text),['one & two']);
});
test('only allow public HTTPS artwork from known locations',()=>{
  for(const url of ['https://example.com/other','http://127.0.0.1/', '/api/identity/v1/session','data:image/svg+xml,hi'])assert.equal(pictureURL(url),null);
  assert.equal(pictureURL('/system/media_attachments/files/1.jpg'),'https://rinspace.com/system/media_attachments/files/1.jpg');
});
test('link to the original status on Rinspace and ignore foreign URLs',()=>{
  const row = {id:'44',content:'<p>你好</p>',createdAt:article.publishedAt,visibility:'public'};
  const [a,b]=notes({items:[{...row,url:'https://rinspace.com/p/44/hello?private=1'},{...row,url:'https://example.org/p/44/link'}]});
  assert.equal(a.url,'https://rinspace.com/p/44/hello');
  assert.equal(b.url,'https://rinspace.com/p/44/'+encodeURIComponent('你好'));
});
