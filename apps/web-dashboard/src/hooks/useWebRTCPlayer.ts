import { useEffect, useRef, useState } from 'react';

export interface UseWebRTCPlayerResult {
  stream: MediaStream | null;
  codecError: boolean;
  loading: boolean;
}

export function useWebRTCPlayer(streamUrl: string | undefined, enabled: boolean): UseWebRTCPlayerResult {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [codecError, setCodecError] = useState(false);
  const [loading, setLoading] = useState(false);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);

  useEffect(() => {
    // If analytics are disabled or streamUrl is not set, don't initiate WebRTC WHEP connection
    if (!enabled || !streamUrl) {
      setStream(null);
      setCodecError(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setCodecError(false);

    // Create PeerConnection
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    peerConnectionRef.current = pc;

    // Request receive-only video transceiver
    try {
      pc.addTransceiver('video', { direction: 'recvonly' });
    } catch (e) {
      console.error("Failed to add video transceiver:", e);
    }

    // Capture incoming tracks
    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        setStream(event.streams[0]);
        setLoading(false);
      }
    };

    // Detect connection drops or decoder issues
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        console.warn("WebRTC ICE negotiation failed. Check network or codec compatibility.");
        setCodecError(true);
        setLoading(false);
      }
    };

    // WHEP Signaling protocol execution
    const startWHEPSession = async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // Standardize the WHEP signaling target URL by ensuring it ends with /whep
        let targetUrl = streamUrl;
        if (!targetUrl.endsWith('/whep')) {
          targetUrl = targetUrl.endsWith('/') ? `${targetUrl}whep` : `${targetUrl}/whep`;
        }

        let response = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/sdp' },
          body: offer.sdp
        });

        if (!response.ok) {
          // Fallback to original streamUrl if the formatted endpoint fails
          response = await fetch(streamUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/sdp' },
            body: offer.sdp
          });
          if (!response.ok) {
            throw new Error(`WHEP negotiation failed with status: ${response.status}`);
          }
        }

        const answerSdp = await response.text();
        if (peerConnectionRef.current === pc) {
          await pc.setRemoteDescription(new RTCSessionDescription({
            type: 'answer',
            sdp: answerSdp
          }));
        }
      } catch (err) {
        console.error("WebRTC WHEP connection error:", err);
        // Show codec/connection error warning overlay
        setCodecError(true);
        setLoading(false);
      }
    };

    startWHEPSession();

    // Strict cleanup function on unmount or URL/enabled changes
    return () => {
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
      }
      setStream(null);
      setLoading(false);
    };
  }, [streamUrl, enabled]);

  return { stream, codecError, loading };
}
