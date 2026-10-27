import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
vi.mock('@/components/per100/MatchCenter',()=>({useRead:vi.fn()}));
import {PreviewContent,type PreviewDocument} from '@/components/per100/MatchPreview';
afterEach(cleanup);
const doc:PreviewDocument={schema:'MATCH_PREVIEW_V1',title:'Бавария — Барселона',subtitle:'Состав и отрезки',authored_at:'2026-10-27T15:00:00Z',as_of:'2026-10-27T14:00:00Z',decision:'Наблюдение',summary:['Условный разбор'],glossary:[['ТМ','Тотал меньше']],sections:[{key:'markets',title:'Рынки',columns:['Линия','Цена'],rows:[[174.5,1.9]]},{key:'models',title:'Модели',text:['<script>Это текст, не HTML</script>']} ]};
test('two layouts retain glossary and show stale warning',()=>{
 render(<PreviewContent data={{available:true,preview:doc,stale_reasons:['Состав изменился'],entry_conditions_active:false}}/>);
 expect(screen.getByRole('status').textContent).toContain('условия входа приостановлены');
 expect(screen.getByText('174.5')).toBeTruthy();
 expect(screen.queryByText('Модели')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Подробно'}));
 expect(screen.getByText('Модели')).toBeTruthy();expect(document.querySelector('script')).toBeNull();
});
test('unpublished and locked previews have explicit states',()=>{
 const v=render(<PreviewContent data={{available:false,preview:null,stale_reasons:[]}}/>);
 expect(screen.getByText('Редакторский разбор пока не опубликован.')).toBeTruthy();
 v.rerender(<PreviewContent data={{available:false,preview:null,stale_reasons:[],access_required:true}}/>);
 expect(screen.getByRole('link',{name:'Личный кабинет'}).getAttribute('href')).toBe('/account');
});
