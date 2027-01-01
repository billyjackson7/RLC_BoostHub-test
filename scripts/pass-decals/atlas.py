import numpy as np;from PIL import Image;from scipy import ndimage as nd;import os
D=os.path.dirname(os.path.abspath(__file__))+'/';im=np.array(Image.open(D+'atlas.png').convert('RGBA')).astype(float)/255;a=im[...,3];o=np.zeros((1024,1024,4),np.uint8);S=512
mean=lambda x:x.reshape(128,4,128,4).mean((1,3))
for j in range(8):
  for i in range(8):
    A=a[j*S:j*S+S,i*S:i*S+S];L=im[j*S:j*S+S,i*S:i*S+S,0]*A;k=A>.5
    sd=nd.distance_transform_edt(k)-nd.distance_transform_edt(~k);L=np.where(k,L,nd.gaussian_filter(L,3)/np.maximum(nd.gaussian_filter(A,3),.02))
    gr=np.hypot(nd.sobel(nd.gaussian_filter(L,1.5),0),nd.sobel(nd.gaussian_filter(L,1.5),1));dome=np.clip(sd/70,0,1)**.5
    o[j*128:j*128+128,i*128:i*128+128]=np.stack([np.clip(mean(sd)/4/32+.5,0,1),np.clip(mean(L),0,1),np.clip(mean(gr)*1.2,0,1),mean(dome)],2)*255+.5
o.tofile(D+'atlas.bin');Image.fromarray(np.concatenate([o[...,:1],o[...,1:2],o[...,2:3]],1).squeeze() if 0 else np.hstack([o[...,k] for k in range(3)])).save(D+'atlas-look.png')
for c in('octane','fennec'):
  m=np.fromfile(D+c+'/map3.bin',np.uint16)
  if m.size==1024*1024*4:
    m=m.reshape(1024,1024,4);q=(m[::2,::2].astype(float)+m[1::2,::2]+m[::2,1::2]+m[1::2,1::2])/4;bad=np.abs(q-m[::2,::2])[...,:3].max(2)>600;q[bad]=m[::2,::2][bad];q.astype(np.uint16).tofile(D+c+'/map3.bin')
