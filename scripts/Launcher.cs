using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
class Launcher {
    [STAThread] static void Main(string[] args) {
        string root=AppDomain.CurrentDomain.BaseDirectory;
        try {
            string node=Path.Combine(root,"runtime","node.exe");
            string server=Path.Combine(root,"server.mjs");
            if(!File.Exists(node)||!File.Exists(server))throw new Exception("运行文件不完整。请保留整个文件夹，不要只复制启动图标。");
            bool verification=Array.IndexOf(args,"--verify")>=0;
            var info=new ProcessStartInfo(node,"\""+server+"\""+(verification?"":" --open"));
            info.WorkingDirectory=root;info.UseShellExecute=false;info.CreateNoWindow=true;info.WindowStyle=ProcessWindowStyle.Hidden;
            var process=Process.Start(info);
            if(process.WaitForExit(3500)&&process.ExitCode!=0)throw new Exception("启动未完成。请打开同目录的“诊断启动.cmd”查看提示。\n已有学习记录仍保留在“数据”目录。");
        } catch(Exception ex) { MessageBox.Show(ex.Message,"MSPM0 学习网站",MessageBoxButtons.OK,MessageBoxIcon.Information); }
    }
}
