const { Telegraf } = require('telegraf');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { createClient } = require('@supabase/supabase-js');

// إعداد المفاتيح
const bot = new Telegraf(process.env.TELEGRAM_TOKEN);
const genAI = new GoogleGenerativeAI(process.env.GEMINI_KEY);
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

const SYSTEM_PROMPT = `أنت الأستاذ الدكتور مصطفى، موجه أول بوزارة التربية والتعليم... (نفس النص السابق)`;

// دالة معالجة الصور
bot.on('photo', async (ctx) => {
    const userId = ctx.from.id;
    const username = ctx.from.username || 'Unknown';

    try {
        // 1. التحقق من الحظر في Supabase
        const { data: user, error } = await supabase
            .from('users')
            .select('*')
            .eq('user_id', userId)
            .single();

        if (user && user.is_banned) {
            return ctx.reply("❌ عذراً، لقد تم حظرك من استخدام البوت.");
        }

        // 2. تسجيل/تحديث بيانات المستخدم وزيادة العداد
        await supabase.from('users').upsert({ 
            user_id: userId, 
            username: username, 
            usage_count: (user?.usage_count || 0) + 1 
        });

        await ctx.reply("⏳ جاري تحليل الصورة واستخراج الإجابة النموذجية...");

        // 3. جلب الصورة ومعالجتها بـ Gemini
        const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
        const fileLink = await ctx.telegram.getFileLink(fileId);
        
        const response = await fetch(fileLink);
        const buffer = await response.arrayBuffer();

        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        const result = await model.generateContent([
            SYSTEM_PROMPT,
            { inlineData: { data: Buffer.from(buffer).toString("base64"), mimeType: "image/jpeg" } }
        ]);

        await ctx.replyWithMarkdown(result.response.text());

    } catch (err) {
        console.error(err);
        ctx.reply("⚠️ حدث خطأ أثناء المعالجة، يرجى المحاولة لاحقاً.");
    }
});

// تصدير الدالة لـ Vercel
module.exports = async (req, res) => {
    try {
        await bot.handleUpdate(req.body);
        res.status(200).send('OK');
    } catch (err) {
        res.status(500).send('Error');
    }
};