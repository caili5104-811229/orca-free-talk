export const playback = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$speaker=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
 $speaker.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::NotSet,[System.Speech.Synthesis.VoiceAge]::NotSet,0,[cultureinfo]'zh-CN')
 $speaker.SetOutputToDefaultAudioDevice()
 $line=[Console]::ReadLine()
 if (!$line) {return}
 $text=[Security.SecurityElement]::Escape([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)))
 [Console]::WriteLine('playing')
 [Console]::Out.Flush()
 $speaker.SpeakSsml("<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'><prosody rate='+20%'>$text</prosody></speak>")
} finally { $speaker.Dispose() }
`
export const speech = String.raw`
$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Speech
Add-Type -ReferencedAssemblies ([System.Speech.Synthesis.SpeechSynthesizer].Assembly.Location) -TypeDefinition @"
using System;
using System.Globalization;
using System.Text;
using System.Speech.Recognition;
using System.Speech.Synthesis;
public class LiveVoice {
 static void Out(string tag,string s) {
   Console.WriteLine(tag+":"+Convert.ToBase64String(Encoding.UTF8.GetBytes(s)));
   Console.Out.Flush();
 }
 public static void Run(bool test) {
  var cn=CultureInfo.GetCultureInfo("zh-CN");
  using(var t=new SpeechSynthesizer())
  using(var r=new SpeechRecognitionEngine(cn)){
   t.SelectVoiceByHints(VoiceGender.NotSet,VoiceAge.NotSet,0,cn);
   r.LoadGrammar(new DictationGrammar());
   r.EndSilenceTimeout=TimeSpan.FromMilliseconds(850);
   r.EndSilenceTimeoutAmbiguous=TimeSpan.FromMilliseconds(1400);
   if(test){
    using(var stream=new System.IO.MemoryStream()){
     t.SetOutputToWaveStream(stream);
     t.Speak("我们要开一家水果店。");
     t.SetOutputToNull();
     stream.Position=0;
     r.SetInputToWaveStream(stream);
     var answer=r.Recognize();
     Out("test",answer==null?"":answer.Text);
     return;
    }
   }
   r.SpeechDetected+=(o,e)=>Out("cut","");
   r.SpeechRecognized+=(o,e)=>Out(e.Result.Confidence<0.4?"draft":"text",e.Result.Text);
   r.SpeechRecognitionRejected+=(o,e)=>Out("reject","");
   r.RecognizeCompleted+=(o,e)=>Out("end","");
   r.SetInputToDefaultAudioDevice();
   r.RecognizeAsync(RecognizeMode.Multiple);
   Out("ready","");
   Console.ReadLine();
  }
 }
}
"@
[LiveVoice]::Run($false)
`
