'use strict';
// The service worker never caches or receives personal state or credentials.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Sintonía',{
  body:'Tu pareja actualizó su estado.',icon:'./icon-192.png',badge:'./icon-192.png',
  tag:'sintonia-update',renotify:true
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const home=new URL('./',self.registration.scope).href;
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const tab=tabs.find(client=>client.url===home);
  if(tab)return tab.focus();
  return self.clients.openWindow(home);
 })());
});