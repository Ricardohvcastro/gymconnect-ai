import { app } from './app.js';
import { secret } from './auth/service.js';
secret();
app.listen(Number(process.env.PORT ?? 3000), () => console.log('API no ar'));
