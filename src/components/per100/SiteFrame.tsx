"use client";
import {usePathname} from 'next/navigation';
import {ReactNode} from 'react';
import {Shell} from '@/components/Shell';
import {Per100Shell} from './Per100Shell';
export function SiteFrame({children}:{children:ReactNode}){const p=usePathname();return p==='/'||['/account','/schedule','/games/','/teams/','/leagues/','/models','/research','/edge-atlas'].some(prefix=>p.startsWith(prefix))?<Per100Shell>{children}</Per100Shell>:<Shell>{children}</Shell>}
