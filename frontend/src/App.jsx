import { useState, useRef, useEffect } from 'react';
import { UploadCloud, FileText, CheckCircle2, ChevronRight, Copy, Download, RefreshCw, LayoutList, ChevronDown, Check } from 'lucide-react';

export default function App() {
  const [step, setStep] = useState('upload'); // 'upload', 'processing_ocr', 'ocr_review', 'processing_ai', 'results'
  const [dpi, setDpi] = useState(300);
  const [file, setFile] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [rawText, setRawText] = useState('');
  const [progress, setProgress] = useState({
    rendering: 'pending', // pending, active, done
    ocr: 'pending',
    ai: 'pending',
    ocrDetails: ''
  });
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  
  const fileInputRef = useRef(null);

  const handleFileDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelection = (selectedFile) => {
    if (selectedFile.type === 'application/pdf') {
      setFile(selectedFile);
      setError(null);
    } else {
      setError('Please select a valid PDF file.');
    }
  };

  const startUploadAndProcessing = async (retryDpi = null) => {
    // If we're retrying, use the new DPI, otherwise use the state
    const currentDpi = retryDpi || dpi;
    if (retryDpi) setDpi(retryDpi);
    
    if (!file) return;
    
    setStep('processing_ocr');
    setProgress({
      rendering: 'active',
      ocr: 'pending',
      ai: 'pending',
      ocrDetails: ''
    });
    setError(null);
    setRawText('');

    const formData = new FormData();
    formData.append('file', file);
    formData.append('dpi', currentDpi);

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      
      if (!response.ok) throw new Error('Upload failed');
      
      const data = await response.json();
      setJobId(data.job_id);
      
      // Setup SSE for Phase 1 (OCR) progress
      const eventSource = new EventSource(`/api/stream/ocr/${data.job_id}`);
      
      eventSource.onmessage = (event) => {
        const payload = JSON.parse(event.data);
        
        if (payload.error) {
          setError(payload.error);
          setStep('upload');
          eventSource.close();
          return;
        }

        if (payload.step === 'rendering') {
          setProgress(p => ({ ...p, rendering: 'active' }));
        } else if (payload.step === 'ocr') {
          setProgress(p => ({ 
            ...p, 
            rendering: 'done', 
            ocr: 'active',
            ocrDetails: `Page ${payload.page} of ${payload.total_pages}`
          }));
        } else if (payload.step === 'ocr_complete') {
          eventSource.close();
          setProgress(p => ({ ...p, ocr: 'done' }));
          setRawText(payload.raw_text);
          setStep('ocr_review');
        }
      };
      
      eventSource.onerror = (e) => {
        console.error('SSE Error:', e);
        eventSource.close();
      };
      
    } catch (err) {
      setError(err.message);
      setStep('upload');
    }
  };

  const startAiAnalysis = async () => {
     setStep('processing_ai');
     setProgress(p => ({ ...p, ai: 'active' }));
     setError(null);

     try {
       const response = await fetch('/api/analyze', {
         method: 'POST',
         headers: {
           'Content-Type': 'application/json',
         },
         body: JSON.stringify({ ocr_text: rawText }),
       });

       if (!response.ok) throw new Error('AI Analysis failed');
       
       const result = await response.json();
       setProgress(p => ({ ...p, ai: 'done' }));
       setResults(result);
       setStep('results');
     } catch(err) {
       setError(err.message);
       setStep('ocr_review');
     }
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
  };

  const copyAllFields = () => {
    navigator.clipboard.writeText(JSON.stringify(results, null, 2));
  };
  
  const exportJson = () => {
     const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(results, null, 2));
     const downloadAnchorNode = document.createElement('a');
     downloadAnchorNode.setAttribute("href",     dataStr);
     downloadAnchorNode.setAttribute("download", "extraction_results.json");
     document.body.appendChild(downloadAnchorNode); 
     downloadAnchorNode.click();
     downloadAnchorNode.remove();
  };

  return (
    <div className="min-h-screen flex flex-col font-sans bg-gray-50/50 text-gray-800">
      {/* Header */}
      <header className="bg-teal-800 text-white shadow-sm sticky top-0 z-10 w-full py-4 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FileText className="h-6 w-6 stroke-[1.5]" />
          <div>
            <h1 className="text-xl font-bold leading-tight">e-Tappal Assist</h1>
            <p className="text-xs text-teal-200 uppercase tracking-widest font-semibold mt-0.5">Registry Clerk Copilot</p>
          </div>
        </div>
        <div className="flex gap-2 text-sm font-medium">
          <button className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 rounded-md transition-colors text-white">
            <UploadCloud className="h-4 w-4" /> Upload
          </button>
          <button className="flex items-center gap-2 px-4 py-2 hover:bg-teal-700/50 rounded-md transition-colors text-teal-50">
            <LayoutList className="h-4 w-4" /> Recent Reports
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-6 py-10 flex flex-col items-center">
        
        {/* Upload Step */}
        {step === 'upload' && (
          <div className="w-full max-w-3xl flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">Upload a Gujarati e-Tappal</h2>
            <p className="text-gray-500 mb-10 text-center max-w-xl leading-relaxed">
              Upload a scanned or digital PDF letter. The system will extract text, analyze content with AI, and pre-fill the e-Sarkar registry form fields for you.
            </p>

            {/* Dropzone */}
            <div 
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleFileDrop}
              className={`w-full max-w-2xl border-2 border-dashed rounded-xl p-12 flex flex-col items-center justify-center transition-all bg-white shadow-sm hover:shadow-md cursor-pointer ${file ? 'border-teal-500 bg-teal-50/10' : 'border-gray-300 hover:border-teal-400'}`}
              onClick={() => fileInputRef.current?.click()}
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={(e) => handleFileSelection(e.target.files[0])} 
                className="hidden" 
                accept=".pdf" 
              />
              
              <div className="h-16 w-16 bg-gray-100 rounded-full flex items-center justify-center text-gray-400 mb-4 group-hover:scale-105 transition-transform duration-300 group-hover:text-teal-500 group-hover:bg-teal-50">
                 <UploadCloud className="h-8 w-8 text-gray-400" />
              </div>

              {file ? (
                <div className="text-center">
                  <p className="font-semibold text-teal-800 text-lg">{file.name}</p>
                  <p className="text-sm text-gray-500 mt-1">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                </div>
              ) : (
                <>
                  <p className="font-semibold text-gray-700 text-lg">Upload Gujarati PDF</p>
                  <p className="text-sm text-gray-500">Drag and drop or click to browse</p>
                  <p className="text-xs text-gray-400 mt-2">PDF files up to 10 MB</p>
                </>
              )}
            </div>

            {error && <p className="text-red-500 mt-4 text-sm font-medium">{error}</p>}

            {/* DPI Settings */}
            <div className="w-full max-w-2xl mt-8 bg-blue-50/50 border border-blue-100 rounded-xl p-6 shadow-sm">
              <div className="flex items-start gap-3">
                 <div className="text-blue-500 mt-0.5"><CheckCircle2 className="h-5 w-5"/></div>
                 <div className="w-full">
                    <h3 className="text-blue-900 font-semibold mb-1 text-sm">DPI Setting for Scanned Documents</h3>
                    <p className="text-xs text-blue-700/80 mb-4 leading-relaxed max-w-[90%]">
                      Higher DPI values (300-400) improve text recognition but take longer to process. Lower values (150-250) are faster but may miss small text.
                    </p>
                    
                    <div className="flex items-center gap-3 flex-wrap">
                      <input 
                        type="number" 
                        value={dpi} 
                        onChange={(e) => setDpi(Number(e.target.value))} 
                        className="border border-blue-200 rounded-md px-3 py-1.5 w-24 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white shadow-sm text-gray-700"
                        min="100"
                        max="1000"
                      />
                      <button onClick={() => setDpi(200)} className={`px-4 py-1.5 rounded-md text-sm border font-medium transition-colors ${dpi === 200 ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-blue-600 border-blue-200 hover:bg-blue-50'}`}>Fast (200)</button>
                      <button onClick={() => setDpi(300)} className={`px-4 py-1.5 rounded-md text-sm border font-medium transition-colors ${dpi === 300 ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-blue-600 border-blue-200 hover:bg-blue-50'}`}>Balanced (300)</button>
                      <button onClick={() => setDpi(400)} className={`px-4 py-1.5 rounded-md text-sm border font-medium transition-colors ${dpi === 400 ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-blue-600 border-blue-200 hover:bg-blue-50'}`}>Quality (400)</button>
                    </div>
                 </div>
              </div>
            </div>

            {/* Action Button */}
            <div className="mt-8">
              <button 
                onClick={() => startUploadAndProcessing()}
                disabled={!file}
                className="bg-teal-700 hover:bg-teal-800 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold py-3 px-10 rounded-full shadow-md hover:shadow-lg transition-all transform hover:-translate-y-0.5 disabled:transform-none flex items-center gap-2"
              >
                Process Document <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {/* Processing Steps Overlay */}
        {(step === 'processing_ocr' || step === 'processing_ai') && (
          <div className="w-full flex-1 flex flex-col items-center justify-center animate-in fade-in zoom-in-95 duration-500">
             
             {/* Progress Stepper */}
             <div className="flex items-center justify-center w-full max-w-2xl my-20">
                
                {/* Step 1: Rendering */}
                <div className="flex flex-col items-center w-32 relative">
                   <div className={`h-12 w-12 rounded-full flex items-center justify-center z-10 transition-colors duration-500 ${progress.rendering === 'active' ? 'bg-teal-500 text-white shadow-lg ring-4 ring-teal-100 animate-pulse' : progress.rendering === 'done' ? 'bg-teal-600 text-white' : 'bg-gray-200 text-gray-400'}`}>
                      {progress.rendering === 'done' ? <Check className="h-6 w-6" /> : <RefreshCw className={`h-5 w-5 ${progress.rendering === 'active' ? 'animate-spin' : ''}`} />}
                   </div>
                   <p className={`mt-4 text-xs font-semibold uppercase tracking-wide ${progress.rendering === 'active' ? 'text-teal-600' : progress.rendering === 'done' ? 'text-teal-700' : 'text-gray-400'}`}>Rendering Pages</p>
                </div>

                <div className={`flex-1 h-0.5 transition-colors duration-500 ${progress.rendering === 'done' ? 'bg-teal-500' : 'bg-gray-200'}`}></div>

                {/* Step 2: OCR */}
                <div className="flex flex-col items-center w-32 relative">
                   <div className={`h-12 w-12 rounded-full flex items-center justify-center z-10 transition-colors duration-500 ${progress.ocr === 'active' ? 'bg-teal-500 text-white shadow-lg ring-4 ring-teal-100' : progress.ocr === 'done' ? 'bg-teal-600 text-white' : 'bg-gray-200 text-gray-400'}`}>
                      {progress.ocr === 'done' ? <Check className="h-6 w-6" /> : <FileText className="h-5 w-5" />}
                      {progress.ocr === 'active' && (
                        <svg className="absolute w-14 h-14 animate-[spin_3s_linear_infinite] text-teal-200" viewBox="0 0 100 100">
                           <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="80 20" strokeLinecap="round" />
                        </svg>
                      )}
                   </div>
                   <p className={`mt-4 text-xs font-semibold uppercase tracking-wide ${progress.ocr === 'active' ? 'text-teal-600' : progress.ocr === 'done' ? 'text-teal-700' : 'text-gray-400'}`}>
                      OCR Reading
                   </p>
                   {progress.ocr === 'active' && progress.ocrDetails && (
                      <p className="text-[10px] text-teal-500 mt-1 font-medium">{progress.ocrDetails}</p>
                   )}
                </div>

                <div className={`flex-1 h-0.5 transition-colors duration-500 ${progress.ocr === 'done' ? 'bg-teal-500' : 'bg-gray-200'}`}></div>

                {/* Step 3: AI Analysis */}
                <div className="flex flex-col items-center w-32 relative">
                   <div className={`h-12 w-12 rounded-full flex items-center justify-center z-10 transition-colors duration-500 ${progress.ai === 'active' ? 'bg-teal-500 text-white shadow-lg ring-4 ring-teal-100 animate-pulse' : progress.ai === 'done' ? 'bg-teal-600 text-white' : 'bg-gray-200 text-gray-400'}`}>
                      <svg className={`h-6 w-6 ${progress.ai === 'active' ? 'animate-pulse' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                   </div>
                   <p className={`mt-4 text-xs font-semibold uppercase tracking-wide ${progress.ai === 'active' ? 'text-teal-600' : progress.ai === 'done' ? 'text-teal-700' : 'text-gray-400'}`}>AI Analysis</p>
                </div>

             </div>

             <div className="mt-8">
               <div className="text-gray-400 font-mono text-sm max-w-lg text-center break-words opacity-70">
                 Job ID: <span className="text-gray-500">{jobId || 'Initializing...'}</span>
               </div>
             </div>
          </div>
        )}

        {/* OCR Review Step */}
        {step === 'ocr_review' && (
           <div className="w-full max-w-4xl flex flex-col pt-4 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-500">
             <div className="flex items-center justify-between mb-6">
                <div>
                   <h2 className="text-2xl font-bold text-gray-900">Review OCR Text</h2>
                   <p className="text-gray-500 mt-1">Please verify the extracted text below. If the quality is poor, you can reject and try a different DPI.</p>
                </div>
                <div className="flex gap-3">
                   <button 
                      onClick={() => setStep('upload')}
                      className="px-4 py-2 border border-red-200 text-red-600 hover:bg-red-50 font-medium rounded-md transition-colors"
                   >
                     Reject & Retry
                   </button>
                   <button 
                      onClick={startAiAnalysis}
                      className="px-6 py-2 bg-teal-700 hover:bg-teal-800 text-white font-medium rounded-md shadow-sm transition-colors flex items-center gap-2"
                   >
                     Approve & Extract <ChevronRight className="h-4 w-4" />
                   </button>
                </div>
             </div>

             {error && <p className="text-red-500 mb-4 text-sm font-medium">{error}</p>}

             <div className="bg-white border border-gray-200 shadow-sm rounded-xl overflow-hidden flex flex-col h-[600px]">
                <div className="bg-gray-50 border-b border-gray-200 px-4 py-3 flex justify-between items-center shrink-0">
                   <div className="text-sm font-semibold text-gray-600 font-mono">Raw Extracted Text ({rawText.length} chars)</div>
                   <div className="text-xs text-gray-400">DPI Used: {dpi}</div>
                </div>
                <div className="p-6 overflow-y-auto w-full flex-1">
                   <pre className="font-mono text-sm text-gray-800 whitespace-pre-wrap break-words leading-relaxed">
                      {rawText}
                   </pre>
                </div>
             </div>
           </div>
        )}

        {/* Results Form Step */}
        {step === 'results' && results && (
          <div className="w-full max-w-5xl pb-20 animate-in slide-in-from-bottom-8 fade-in duration-700 flex flex-col gap-6">
            
            {/* Top Bar for Document Status */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex items-center justify-between">
               <div className="flex items-center gap-4">
                  <div className="h-12 w-12 bg-teal-50 rounded-lg flex items-center justify-center text-teal-600">
                     <FileText className="h-6 w-6" />
                  </div>
                  <div>
                     <h2 className="text-xl font-bold text-gray-900">{results.documentDetails.documentName || "document.pdf"}</h2>
                     <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-gray-500 font-medium">27 Feb 2026, 5:20 pm</span>
                        <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs font-bold rounded-full border border-green-200">done</span>
                     </div>
                  </div>
               </div>
               
               <div className="flex flex-col items-end">
                  <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">CONFIDENCE</span>
                  <div className="px-3 py-1 bg-yellow-100/80 text-yellow-700 text-sm font-bold rounded-full border border-yellow-200">
                    {results.overallConfidence}%
                  </div>
               </div>
            </div>

            {/* Action Buttons Row */}
            <div className="flex items-center justify-between bg-white/50 py-2 rounded-lg">
               <div className="flex items-center gap-3">
                  <button className="px-4 py-2 flex items-center gap-2 text-sm font-semibold text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 shadow-sm transition-colors">
                     <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
                     Copy Report Link
                  </button>
                  <button onClick={exportJson} className="px-4 py-2 flex items-center gap-2 text-sm font-semibold text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 shadow-sm transition-colors">
                     <Download className="h-4 w-4 text-gray-500" /> Export JSON
                  </button>
                  <button onClick={copyAllFields} className="px-4 py-2 flex items-center gap-2 text-sm font-semibold text-white bg-teal-700 border border-teal-800 rounded-md hover:bg-teal-800 shadow-sm transition-colors">
                     <Copy className="h-4 w-4" /> Copy All Fields
                  </button>
               </div>
               
               <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-gray-500">Overall Confidence</span>
                  <div className="px-2.5 py-1 bg-yellow-100/80 text-yellow-700 text-xs font-bold rounded-full border border-yellow-200">
                    {results.overallConfidence}%
                  </div>
               </div>
            </div>

            {/* Document Details Card */}
            <div className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden">
               <div className="bg-teal-700 px-5 py-3 text-white font-bold flex justify-between items-center text-sm">
                  Document Details
                  <span className="bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full text-xs font-bold tracking-wide">80%</span>
               </div>
               <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                  
                  <div className="col-span-1 md:col-span-2 space-y-2">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Confidential</label>
                    <div className="flex items-center gap-3">
                       <button className={`px-4 py-2 rounded-md border text-sm font-medium flex items-center gap-2 transition-colors ${results.documentDetails.confidential.toLowerCase() === 'normal' ? 'bg-teal-50 border-teal-600 text-teal-700' : 'bg-white border-gray-300 text-gray-600'}`}>
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4a9 9 0 11-8.99-9" /></svg>
                          Normal
                       </button>
                       <button className={`px-4 py-2 rounded-md border text-sm font-medium flex items-center gap-2 transition-colors ${results.documentDetails.confidential.toLowerCase() === 'confidential' ? 'bg-red-50 border-red-500 text-red-700' : 'bg-white border-gray-300 text-gray-600'}`}>
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                          Confidential
                       </button>
                       <button className="p-2 text-gray-300 hover:text-gray-500"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="col-span-1 md:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Document Name</label>
                    <div className="flex items-center gap-2">
                      <input type="text" readOnly value={results.documentDetails.documentName} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 focus:outline-none text-sm" />
                      <button onClick={() => copyToClipboard(results.documentDetails.documentName)} className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="col-span-1 md:col-span-2 space-y-2">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Received From Type</label>
                    <div className="flex flex-wrap items-center gap-2">
                       <button className={`px-4 py-2 rounded-md border text-sm font-medium transition-colors ${results.documentDetails.receivedFromType === 'State Government Offices' ? 'bg-teal-50 border-teal-600 text-teal-700' : 'bg-white border-gray-300 text-gray-600'}`}>
                         State Government Offices
                       </button>
                       <button className={`px-4 py-2 rounded-md border text-sm font-medium transition-colors ${results.documentDetails.receivedFromType === 'District / Taluka Offices' ? 'bg-teal-50 border-teal-600 text-teal-700' : 'bg-white border-gray-300 text-gray-600'}`}>
                         District / Taluka Offices
                       </button>
                       <button className={`px-4 py-2 rounded-md border text-sm font-medium transition-colors ${results.documentDetails.receivedFromType === 'External Agencies / Sources / Citizens' ? 'bg-teal-50 border-teal-600 text-teal-700' : 'bg-white border-gray-300 text-gray-600'}`}>
                         External Agencies / Sources / Citizens
                       </button>
                       <button className="p-2 text-gray-300 hover:text-gray-500"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>
               </div>
            </div>

            {/* Letter Details Card */}
            <div className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden">
               <div className="bg-teal-700 px-5 py-3 text-white font-bold text-sm">
                  Letter Details
               </div>
               <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Date of Letter</label>
                    <div className="flex items-center gap-2">
                      <input type="text" readOnly value={results.letterDetails.dateOfLetter} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                       <button onClick={() => copyToClipboard(results.letterDetails.dateOfLetter)} className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Date of Receiving</label>
                    <div className="flex items-center gap-2">
                      <input type="text" readOnly value={results.letterDetails.dateOfReceiving} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                      <button onClick={() => copyToClipboard(results.letterDetails.dateOfReceiving)} className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Receiving Mode</label>
                    <div className="relative">
                      <select className="w-full appearance-none bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm focus:outline-none" defaultValue={results.letterDetails.receivingMode}>
                        <option>-- Select --</option>
                        <option value={results.letterDetails.receivingMode}>{results.letterDetails.receivingMode}</option>
                      </select>
                      <ChevronDown className="h-4 w-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Reference From</label>
                    <div className="flex items-center gap-2">
                      <input type="text" readOnly value={results.letterDetails.referenceFrom} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                      <button onClick={() => copyToClipboard(results.letterDetails.referenceFrom)} className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>
                  
                  <div className="col-span-1 md:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Reference Number</label>
                    <div className="flex items-center gap-2">
                      <input type="text" readOnly value={results.letterDetails.referenceNumber} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                    </div>
                  </div>

                  <div className="col-span-1 md:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Tappal Subject</label>
                    <div className="flex items-start gap-2">
                      <textarea readOnly value={results.letterDetails.tappalSubject} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 min-h-[60px] resize-none text-sm" />
                      <button onClick={() => copyToClipboard(results.letterDetails.tappalSubject)} className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="col-span-1 md:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest mt-2">Subject Summary</label>
                    <div className="flex items-start gap-2">
                      <input readOnly value={results.letterDetails.subjectSummary} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                      <button onClick={() => copyToClipboard(results.letterDetails.subjectSummary)} className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>
               </div>
            </div>

            {/* Sender Details Card */}
            <div className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden">
               <div className="bg-teal-700 px-5 py-3 text-white font-bold text-sm">
                  Sender Details
               </div>
               <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Department</label>
                    <div className="flex items-center gap-2">
                      <select className="flex-1 appearance-none bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm focus:outline-none" defaultValue={results.senderDetails.department}>
                        <option value={results.senderDetails.department}>{results.senderDetails.department}</option>
                      </select>
                      <button className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Head of Department (HOD)</label>
                    <input type="text" readOnly value={results.senderDetails.hod} className="w-full bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Sender Name</label>
                    <input type="text" readOnly value={results.senderDetails.senderName} className="w-full bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-widest">Designation</label>
                    <input type="text" readOnly value={results.senderDetails.designation} className="w-full bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-sm" />
                  </div>
               </div>
            </div>

            {/* Routing Recommendation Card */}
            <div className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden mb-8">
               <div className="bg-[#12726c] px-5 py-3 text-white font-bold text-sm">
                  Routing Recommendation
               </div>
               <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-6">
                  
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none">To Office</label>
                    <div className="flex items-center gap-2">
                      <input type="text" readOnly value={results.routingRecommendation.toOffice} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-[13px] focus:outline-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none">Recommended Section</label>
                     <div className="flex items-center gap-2">
                        <input type="text" readOnly value={results.routingRecommendation.recommendedSection} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-[13px] focus:outline-none" />
                        <button className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none">Recommended User Role</label>
                    <div className="flex items-center gap-2">
                       <input type="text" readOnly value={results.routingRecommendation.recommendedUserRole} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 text-[13px] focus:outline-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                     <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none">Reasoning</label>
                     <div className="flex items-start gap-2">
                        <textarea readOnly value={results.routingRecommendation.reasoning} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-500 italic min-h-[50px] resize-none text-[13px] leading-relaxed focus:outline-none" />
                        <button className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                     </div>
                  </div>
               </div>
            </div>

            {/* Standard Subject Matching */}
            <div className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden mb-8">
               <div className="bg-[#12726c] px-5 py-3 text-white font-bold text-sm">
                  Standard Subject Matching
               </div>
               <div className="p-6">
                  
                  {/* Selectable Matches Row */}
                  <div className="flex gap-4 mb-6">
                     {results.standardSubjectMatches.slice(0, 1).map((match, i) => (
                        <div key={i} className="border-2 border-[#1cc2a6] rounded-lg p-3 w-[260px] relative">
                           <div className="absolute top-2 right-2 text-[#1cc2a6]">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                           </div>
                           <p className="font-semibold text-gray-800 text-[13px] pr-6 truncate">{match.subject}</p>
                           
                           <div className="mt-6 flex items-center justify-between">
                             <div className="flex items-center gap-2 flex-1 mr-4">
                                <span className="text-[9px] text-gray-400 font-bold uppercase tracking-widest">Match</span>
                                <div className="h-1 bg-gray-200 flex-1 rounded-full overflow-hidden">
                                  <div className="h-full bg-[#f68b33]" style={{ width: `${match.matchPercentage}%`}}></div>
                                </div>
                             </div>
                             <span className="text-xs font-bold text-gray-900">{match.matchPercentage}%</span>
                           </div>
                        </div>
                     ))}
                  </div>

                  {/* Selected Input Box */}
                  <div className="space-y-1.5">
                     <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Selected Standard Subject</label>
                     <div className="flex items-center gap-2">
                        <input type="text" readOnly value={results.selectedStandardSubject} className="flex-1 bg-white border border-gray-300 rounded-md px-3 py-2 text-gray-900 font-semibold text-sm focus:outline-none" />
                        <button className="p-2 text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                     </div>
                  </div>
               </div>
            </div>
            
            <p className="text-center text-xs text-gray-400 mt-2 font-medium mb-10">Demo Application -- Not connected to e-Sarkar production system</p>
          </div>
        )}
      </main>
    </div>
  );
}