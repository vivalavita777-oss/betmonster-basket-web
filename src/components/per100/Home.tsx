"use client";
import {useRouter} from 'next/navigation';
import concept from '@/lib/per100/concept.json';
import {destinations,useLocale} from './Per100Shell';
export function Home(){const {lang}=useLocale();const router=useRouter();return <div onClick={e=>{const button=(e.target as HTMLElement).closest<HTMLElement>('[data-go]');if(button)router.push(destinations[button.dataset.go!])}} dangerouslySetInnerHTML={{__html:concept.home[lang]}}/>}
