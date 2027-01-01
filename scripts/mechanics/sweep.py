import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # noqa: E401,E702
from phys import Sim, math, level, dot, clamp
from search import half, kick
sim = Sim()
H = dict(hold=7, gap=4, cancel=36, roll=36, side=1.0, flat=.5)
f=lambda r: "%d/%d"%(min(r[0],999),r[1])
for flat in (.0,.4,.7,.85): print("half flat",flat,[(c,f(half(sim,{**H,"cancel":c,"roll":c,"flat":flat}))) for c in range(16,54,3)])
print("half roll earlier",[(c,f(half(sim,{**H,"roll":c}))) for c in range(2,50,6)])
print("half roll later",[(c,f(half(sim,{**H,"roll":c}))) for c in range(36,80,5)])
print("half gap",[(c,f(half(sim,{**H,"gap":c}))) for c in range(1,24,3)])
K = dict(drive=44, steer=12, steerBy=.3, hold=7, gap=4, cancel=5, roll=42, dp=.7, dy=.6, late=.5, yaw=0, side=1.0)
for dy in (.3,.45,.6,.8,1.1): print("kick dy",dy,[(c,f(kick(sim,{**K,"cancel":c,"dy":dy}))) for c in range(3,22,2)])
for l in (1,.5,0): print("kick late",l,[(c,f(kick(sim,{**K,"late":l,"roll":c}))) for c in range(6,70,8)])
