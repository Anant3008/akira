const $ = id => document.getElementById(id);
const posts = [
  {id:'first',name:'Nora Vale',initial:'N',tone:'coral',art:'sunset',title:'Golden hour',caption:'The evening light never disappoints.',likes:25},
  {id:'second',name:'Mika Chen',initial:'M',tone:'lilac',art:'city',title:'City in motion',caption:'A weekend exploring the city.',likes:14},
  {id:'third',name:'Taylor Reed',initial:'T',tone:'mint',art:'forest',title:'Quiet trails',caption:'A little time away from the screen.',likes:32},
];
function renderPost(post){
  const article=document.createElement('article'); article.className='post'; article.id=post.id+'-post';
  const head=document.createElement('div'); head.className='post-head';
  const avatar=document.createElement('span'); avatar.className='avatar '+post.tone; avatar.textContent=post.initial;
  const person=document.createElement('div'), name=document.createElement('strong'), time=document.createElement('small'); name.textContent=post.name; time.textContent=post.id==='new'?'Just now':'In your circle'; person.append(name,time); head.append(avatar,person);article.append(head);
  if(post.art){const art=document.createElement('div');art.className='art '+post.art;const title=document.createElement('strong');title.textContent=post.title;art.append(title);article.append(art);}else{const text=document.createElement('div');text.className='text-post';text.id='new-post-text';text.textContent=post.caption;article.append(text);}
  const footer=document.createElement('div');footer.className='post-footer';const like=document.createElement('button');like.id=post.id+'-like';like.type='button';like.setAttribute('aria-pressed','false');let liked=false;like.textContent=`♡ Like ${post.likes}`;like.addEventListener('click',()=>{liked=!liked;like.classList.toggle('liked',liked);like.setAttribute('aria-pressed',String(liked));like.textContent=liked?`♥ Liked ${post.likes+1}`:`♡ Like ${post.likes}`;});footer.append(like);
  if(post.art){const caption=document.createElement('p');caption.className='caption';caption.textContent=post.caption;footer.append(caption);}article.append(footer);return article;
}
posts.forEach(post=>$('posts').append(renderPost(post)));
$('feed').addEventListener('scroll',()=>{$('feed-position').textContent=$('feed').scrollTop>150?'More posts in your feed':'Latest posts';});
function showFeed(){ $('heading').textContent='Your feed'; $('feed').hidden=false; $('chat').hidden=true;$('feed-position').hidden=false;$('home').classList.add('active');$('open-chat').classList.remove('active');}
$('home').onclick=showFeed;
$('new-post').onclick=()=>{$('composer').hidden=false;$('post-caption').focus();};
$('cancel-post').onclick=()=>{$('composer').hidden=true;};
$('post-form').addEventListener('submit',event=>{event.preventDefault();const caption=$('post-caption').value.trim();if(!caption)return;const post={id:'new',name:'Jamie Park',initial:'J',tone:'mint',caption,likes:0};$('posts').prepend(renderPost(post));$('post-form').reset();$('composer').hidden=true;showFeed();$('feed').scrollTop=0;});
$('open-chat').onclick=()=>{$('heading').textContent='Messages';$('chat').hidden=false;$('feed').hidden=true;$('feed-position').hidden=true;$('open-chat').classList.add('active');$('home').classList.remove('active');};
$('chat-form').addEventListener('submit',event=>{event.preventDefault();const text=$('message-input').value.trim();if(!text)return;const message=document.createElement('p');message.className='bubble me';message.id='sent-message';message.textContent=text;$('messages').append(message);$('chat-form').reset();$('messages').scrollTop=$('messages').scrollHeight;});
