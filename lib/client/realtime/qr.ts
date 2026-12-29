"use client";
import { apiRequest } from "@/lib/client/http";

/** QR sockets receive status only; session cookies and encrypted key transfer
 * still come from the owner-authenticated status endpoint. */
export function subscribeQrStatus(qrToken: string, changed: () => void) {
  let stopped=false, socket:WebSocket|null=null, retry:ReturnType<typeof setTimeout>|undefined;
  let connected=false;
  const connect=async()=>{
    try {
      const auth=await apiRequest<{ticket:string;url:string}>("/api/auth/qr/realtime",{method:"POST",body:JSON.stringify({qrToken})});
      if(stopped)return;
      const url=new URL(auth.url,location.origin);url.protocol=location.protocol==="https:"?"wss:":"ws:";
      const ws=new WebSocket(url);socket=ws;
      ws.onopen=()=>ws.send(JSON.stringify({ticket:auth.ticket}));
      ws.onmessage=event=>{
        if(stopped)return;
        const frame=JSON.parse(event.data);
        if(frame.type==="ping"){ws.send('{"type":"pong"}');return;}
        if(frame.type==="qr-status"){connected=true;if(frame.status==="approved"||frame.status==="expired")changed();}
      };
      ws.onerror=()=>ws.close();
      ws.onclose=()=>{connected=false;if(!stopped)retry=setTimeout(()=>void connect(),1500);};
    }catch{if(!stopped)retry=setTimeout(()=>void connect(),3000);}
  };
  void connect();
  return {isConnected:()=>connected,close(){stopped=true;clearTimeout(retry);socket?.close();}};
}
