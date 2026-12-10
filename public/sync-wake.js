self.addEventListener('sync',event=>{if(event.tag==='gas-sync')event.waitUntil(self.clients.matchAll({type:'window'}).then(clients=>{for(const client of clients)client.postMessage('gas-sync')}))})
