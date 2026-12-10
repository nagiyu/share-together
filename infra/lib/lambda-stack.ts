import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';
import {
  grantErrorEventsWrite,
  LambdaStackBase,
  LambdaStackBaseProps,
  getServiceUrl,
} from '@nagiyu/infra-common';
import { WebRuntimePolicy } from './policies/web-runtime-policy';

export interface LambdaStackProps extends cdk.StackProps {
  environment: string;
  appVersion: string;
  dynamoTable: dynamodb.ITable;
}

export class LambdaStack extends LambdaStackBase {
  public readonly webRuntimePolicy: iam.IManagedPolicy;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    const { environment, appVersion, dynamoTable, ...stackProps } = props;
    const nextAuthSecret = scope.node.tryGetContext('nextAuthSecret') || 'PLACEHOLDER';

    const baseProps: LambdaStackBaseProps = {
      ...stackProps,
      serviceName: 'share-together',
      environment: environment as 'dev' | 'prod',
      lambdaConfig: {
        // CloudFormation 管理外の同名ロググループが既にあり、LogGroup を作ると名前が衝突するため
        // 既存のものを引き継ぐ。この関数が既存だから付けているもので、新しい関数では付けない。
        adoptExistingLogGroup: true,
        memorySize: 1024,
        timeout: 30,
        environment: {
          NODE_ENV: environment,
          // NAGIYU_ENV: 共通ライブラリ (`@nagiyu/nextjs`) が、NextAuth の Cookie のドメインと名前を
          // dev / prod で切り替えるために読む。NODE_ENV は Next.js のビルド時に 'production' へ
          // 静的置換されるため、デプロイ後の dev/prod 判定には使えない。未設定は prod 扱いになる。
          NAGIYU_ENV: environment,
          APP_VERSION: appVersion,
          DYNAMODB_TABLE_NAME: dynamoTable.tableName,
          AUTH_URL: getServiceUrl('auth', environment as 'dev' | 'prod'),
          NEXT_PUBLIC_AUTH_URL: getServiceUrl('auth', environment as 'dev' | 'prod'),
          APP_URL: getServiceUrl('share-together', environment as 'dev' | 'prod'),
          AUTH_SECRET: nextAuthSecret,
          ERROR_EVENTS_TABLE_NAME: `nagiyu-error-events-${environment}`,
        },
      },
      enableFunctionUrl: true,
    };

    super(scope, id, baseProps);

    grantErrorEventsWrite(this.executionRole, environment as 'dev' | 'prod');

    this.webRuntimePolicy = new WebRuntimePolicy(this, 'WebRuntimePolicy', {
      dynamoTable,
      envName: environment,
    });

    this.executionRole.addManagedPolicy(this.webRuntimePolicy);

    if (environment !== 'prod') {
      this.destroyLogGroupOnDelete();
    }

    new cdk.CfnOutput(this, 'WebRuntimePolicyArn', {
      value: this.webRuntimePolicy.managedPolicyArn,
      description: 'Web Runtime Managed Policy ARN',
    });
  }

  /**
   * dev はスタックを消すときに、関数のロググループも消す。
   *
   * 既存のロググループを引き継ぐ形では、ロググループは CloudFormation のリソースにならず、
   * 保持期間を付けるカスタムリソース (Custom::LogRetention) が受け持つ。基底のスタックは、その削除の設定を受け取らないので、
   * カスタムリソースに直に付け、カスタムリソースの Lambda のロールにロググループの削除を許す。prod のテンプレートは変えない
   */
  private destroyLogGroupOnDelete(): void {
    const logRetention = this.lambdaFunction.node.findChild('LogRetention').node
      .defaultChild as cdk.CfnResource;
    logRetention.addPropertyOverride('RemovalPolicy', cdk.RemovalPolicy.DESTROY);

    // カスタムリソースの Lambda は、スタックに 1 つだけ、CDK が決めたこの ID で置かれる
    const provider = this.node.findChild('LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a');
    const providerRole = provider.node.findChild('ServiceRole') as iam.Role;
    providerRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ['logs:DeleteLogGroup'],
        resources: [
          this.formatArn({
            service: 'logs',
            resource: 'log-group',
            resourceName: `/aws/lambda/${this.lambdaFunction.functionName}:*`,
            arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
          }),
        ],
      })
    );
  }
}
