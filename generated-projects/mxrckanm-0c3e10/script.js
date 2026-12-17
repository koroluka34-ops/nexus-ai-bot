document.addEventListener('DOMContentLoaded',function(){
    const toggle=document.getElementById('theme-toggle');
    toggle.addEventListener('click',()=>{
        document.body.classList.toggle('dark');
        const mode=document.body.classList.contains('dark')?'Dark':'Light';
        toggle.textContent=`Switch to ${mode==='Dark'?'Light':'Dark'} Mode`;
    });
    // Set initial button text
    toggle.textContent='Switch to Dark Mode';
});