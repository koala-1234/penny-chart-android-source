// 2.8.67: paint the 일반(light) paper before the modules load, so a light start does not flash black.
try{if(localStorage.getItem('penny.android.style')==='light')document.documentElement.classList.add('light-boot');}catch{}
