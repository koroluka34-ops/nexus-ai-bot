document.getElementById('learn-more').addEventListener('click',function(){
  document.getElementById('about').scrollIntoView({behavior:'smooth'});
});

document.querySelectorAll('a[href^="#"]').forEach(anchor=>{
  anchor.addEventListener('click',function(e){
    e.preventDefault();
    const target=document.querySelector(this.getAttribute('href'));
    if(target){target.scrollIntoView({behavior:'smooth'});}
  });
});
