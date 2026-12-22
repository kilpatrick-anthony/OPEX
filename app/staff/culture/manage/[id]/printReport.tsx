'use client';

export function PrintReport() {
  return <button type="button" className="hr-button" onClick={()=>window.print()}>Print or save PDF</button>;
}
